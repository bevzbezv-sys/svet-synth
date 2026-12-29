import {
  pointsVert,
  pointsFrag,
  quadVert,
  fbFrag,
  postFrag
} from './shaders.js'
import { parts, partAt } from './arrangement.js'
import { getStore, env } from './store.js'
import { getPosition, bandLevel, getHeat } from './controller.js'
import { updateBreathing, decayEnvelopes } from './automation.js'
import { ease, smooth, burst } from './utilities.js'

// Визуал «Свет»: облако точек, как в TouchDesigner. Каждый кадр читает
// свойства света из store и события звука из env

let gl = null
let canvas = null
let points, feedback, post
let gridBuffer, quadBuffer, gridSize
let scene, feedbackA, feedbackB
let width = 0
let height = 0
let sceneWidth = 0
let sceneHeight = 0

// Что слышит анализ: средние частоты (пэд, звон, мелодия) и высокие (хэты)
const listen = { mid: 0, peak: -55, high: 0, highPeak: -65 }

// Форма облака: размер, волны, кульминация, раскрытие и точка в центре
const vis = {
  grow: 0.8,
  peak: 0,
  wave: 0,
  spread: 0,
  dot: 0,
  mid: 0.3,
  high: 0
}

let last = 0
let start = 0
let zPosition = 0
let zScale = 0
const zHistory = new Array(16).fill(0)
let ping = true

function compile(type, source) {
  const shader = gl.createShader(type)
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(shader))
  }
  return shader
}

function program(vertex, fragment, attribute) {
  const p = gl.createProgram()
  gl.attachShader(p, compile(gl.VERTEX_SHADER, vertex))
  gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fragment))
  gl.bindAttribLocation(p, 0, attribute)
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(p))
  }

  const uniforms = {}
  const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS)
  for (let i = 0; i < count; i++) {
    const name = gl.getActiveUniform(p, i).name
    uniforms[name] = gl.getUniformLocation(p, name)
  }
  return { p, u: uniforms }
}

function renderTarget() {
  return { tex: gl.createTexture(), fbo: gl.createFramebuffer() }
}

function setupTarget(target, w, h) {
  gl.bindTexture(gl.TEXTURE_2D, target.tex)
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    w,
    h,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    null
  )
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo)
  gl.framebufferTexture2D(
    gl.FRAMEBUFFER,
    gl.COLOR_ATTACHMENT0,
    gl.TEXTURE_2D,
    target.tex,
    0
  )
  gl.clearColor(0, 0, 0, 1)
  gl.clear(gl.COLOR_BUFFER_BIT)
}

// Размер холста: визуал занимает место над панелью
function resizeVisual() {
  if (!gl) return
  const dpr = Math.min(devicePixelRatio || 1, 1.5)
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  if (!w || !h) return

  width = Math.floor(w * dpr)
  height = Math.floor(h * dpr)
  if (canvas.width === width && canvas.height === height) return

  canvas.width = width
  canvas.height = height
  // Облако считается в меньшем разрешении: так быстрее, а свет и так мягкий
  const scale = w < 700 ? 0.6 : 0.75
  sceneWidth = Math.max(1, Math.floor(width * scale))
  sceneHeight = Math.max(1, Math.floor(height * scale))
  setupTarget(scene, sceneWidth, sceneHeight)
  setupTarget(feedbackA, sceneWidth, sceneHeight)
  setupTarget(feedbackB, sceneWidth, sceneHeight)
}

function startVisual(element) {
  canvas = element
  gl = canvas.getContext('webgl', {
    antialias: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false
  })
  if (!gl) return

  points = program(pointsVert, pointsFrag, 'aUV')
  feedback = program(quadVert, fbFrag, 'a')
  post = program(quadVert, postFrag, 'a')

  gridSize = innerWidth < 700 ? 200 : 300
  const grid = new Float32Array(gridSize * gridSize * 2)
  for (let y = 0, k = 0; y < gridSize; y++) {
    for (let x = 0; x < gridSize; x++) {
      grid[k++] = x / (gridSize - 1)
      grid[k++] = y / (gridSize - 1)
    }
  }
  gridBuffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, gridBuffer)
  gl.bufferData(gl.ARRAY_BUFFER, grid, gl.STATIC_DRAW)
  quadBuffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW
  )
  gl.enableVertexAttribArray(0)

  scene = renderTarget()
  feedbackA = renderTarget()
  feedbackB = renderTarget()
  resizeVisual()

  last = performance.now()
  start = last
  requestAnimationFrame(frame)
}

// МАТРИЦЫ КАМЕРЫ

function multiply(m, n) {
  const out = new Float32Array(16)
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let sum = 0
      for (let k = 0; k < 4; k++) sum += m[k * 4 + r] * n[c * 4 + k]
      out[c * 4 + r] = sum
    }
  }
  return out
}

function perspective(fov, aspect, near, far) {
  const t = 1 / Math.tan(fov / 2)
  // prettier-ignore
  return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0])
}

// prettier-ignore
const rotateY = (r) => new Float32Array([Math.cos(r), 0, -Math.sin(r), 0, 0, 1, 0, 0, Math.sin(r), 0, Math.cos(r), 0, 0, 0, 0, 1])
// prettier-ignore
const rotateX = (r) => new Float32Array([1, 0, 0, 0, 0, Math.cos(r), Math.sin(r), 0, 0, -Math.sin(r), Math.cos(r), 0, 0, 0, 0, 1])
// prettier-ignore
const moveBack = (z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -z, 1])

// ФОРМА ОБЛАКА

// Где свет в жизни: в свободной игре облако раскрывается от числа голосов,
// в Демо — по сценарию: точка → удары сердца → волны → … → обратно в точку
function updateShape(dt) {
  const { started, playing, mode, voices, bpm } = getStore()
  const position = started ? getPosition() : 0
  const part = started ? partAt(Math.floor(position), mode) : parts[0]
  const progress = (position - part.from) / (part.to - part.from)

  vis.grow = ease(
    vis.grow,
    part.grow * (1 + 0.35 * env.note + 0.14 * env.bass + 0.25 * env.heat),
    6,
    dt
  )
  vis.wave = ease(vis.wave, part.wave, 0.8, dt)
  vis.peak = ease(vis.peak, part.peak || 0, 0.7, dt)

  const barSeconds = 240 / bpm
  const partSeconds = (part.to - part.from) * barSeconds
  const seconds = progress * partSeconds
  const sounding = voices.filter(
    (v) => !v.alwaysOn && v.on && v.volume > 0.01
  ).length
  let spread = 1
  let dot = 0

  if (!started) {
    spread = 0
    dot = 0.3
  } else if (mode !== 'demo') {
    spread = playing && sounding ? Math.min(1, 0.3 + 0.24 * sounding) : 0
    dot = 0.3
  } else if (part === parts[0]) {
    const release = 3 * barSeconds
    const wavesFrom = release + 0.4
    const life = smooth(seconds / 3) * (1 - smooth((seconds - release) / 0.7))
    dot = life * (0.2 + 0.7 * vis.mid + 1.1 * env.heart)
    spread =
      seconds < wavesFrom
        ? 0
        : 0.5 * burst((seconds - wavesFrom) / (partSeconds - wavesFrom))
  } else if (part === parts[1]) {
    spread = 0.5 + 0.5 * smooth(progress)
  } else if (part === parts[parts.length - 1]) {
    const shrink = 5 * barSeconds
    const dotFrom = shrink - 0.3
    const dotEnd = shrink + 1.5 * barSeconds
    const x = Math.min(1, seconds / shrink)
    spread = seconds < shrink ? 1 - (x * 0.55 + 0.45 * smooth(x)) : 0
    const life =
      smooth((seconds - dotFrom) / 0.6) * (1 - smooth((seconds - dotEnd) / 2.5))
    dot = life * (0.2 + 0.7 * vis.mid + 1.1 * env.heart)
  }

  vis.spread = ease(vis.spread, spread, 6, dt)
  // Без музыки нота зажигает точку
  vis.dot =
    (dot + 1.3 * env.note + 1.5 * env.heat) * (1 - smooth(vis.spread / 0.3))
}

// Как в TouchDesigner: яркость идёт за средними частотами почти без задержки
function updateListening(dt) {
  const { started, playing } = getStore()
  const live = started && playing

  const raw = live ? bandLevel(300, 3500) : -100
  listen.peak =
    raw > listen.peak
      ? ease(listen.peak, raw, 0.7, dt)
      : Math.max(listen.peak - dt, -70)
  listen.mid = ease(
    listen.mid,
    Math.min(1.3, Math.max(0, (raw - (listen.peak - 30)) / 30)),
    10,
    dt
  )

  const rawHigh = live ? bandLevel(5000, 11000) : -100
  listen.highPeak =
    rawHigh > listen.highPeak
      ? ease(listen.highPeak, rawHigh, 0.7, dt)
      : Math.max(listen.highPeak - dt, -80)
  listen.high = ease(
    listen.high,
    Math.min(1.3, Math.max(0, (rawHigh - (listen.highPeak - 24)) / 24)),
    14,
    dt
  )

  vis.mid = started ? listen.mid : 0.35
  vis.high = listen.high
}

// КАДР

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  const t = (now - start) / 1000
  const { started, playing, lights } = getStore()

  updateBreathing(dt)
  decayEnvelopes(dt)
  // Накал не затухает сам: он держится, пока держишь ноту
  env.heat = ease(env.heat, getHeat(), 8, dt)
  updateShape(dt)
  updateListening(dt)
  resizeVisual()

  // Скорость шума: чем больше событий в музыке, тем быстрее течёт облако
  const events =
    env.kick * 1.2 * (0.5 + lights.punch) +
    env.snare +
    env.bass * 0.4 +
    env.arp * 0.3 +
    env.lead * 0.8 +
    env.high * 0.3
  const moving = playing || !started ? 1 : 0
  zPosition +=
    dt *
    (0.04 + 0.22 * events + 0.08 * vis.peak) *
    (0.3 + 0.7 * vis.spread) *
    moving
  zScale += dt * (0.1 + 0.5 * env.high)
  zHistory.unshift(zPosition)
  zHistory.pop()

  drawPoints(t, lights)
  const target = drawFeedback(lights)
  drawScreen(target, lights)

  requestAnimationFrame(frame)
}

// 1. Точки → scene, три прохода по каналам с задержкой во времени:
// чем сильнее Призма, тем сильнее расходятся цвета (rgbaDelay)
function drawPoints(t, lights) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fbo)
  gl.viewport(0, 0, sceneWidth, sceneHeight)
  gl.clearColor(0, 0, 0, 1)
  gl.clear(gl.COLOR_BUFFER_BIT)
  gl.useProgram(points.p)
  gl.bindBuffer(gl.ARRAY_BUFFER, gridBuffer)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE)

  const camera = multiply(
    moveBack(3.0),
    multiply(rotateX(0.35 + 0.1 * Math.sin(t * 0.13)), rotateY(t * 0.12))
  )
  const mvp = multiply(
    perspective(0.8, sceneWidth / sceneHeight, 0.1, 20),
    camera
  )
  const u = points.u
  const kickHit = env.kick * 1.7 * lights.punch

  gl.uniformMatrix4fv(u.uMVP, false, mvp)
  gl.uniform1f(u.uGrow, vis.grow * (1 + 0.05 * kickHit))
  gl.uniform1f(u.uSpread, vis.spread)
  gl.uniform1f(u.uWave, vis.wave)
  gl.uniform1f(u.uScaleZ, zScale)
  gl.uniform1f(u.uPx, sceneHeight * 0.0045 * (1 + 0.4 * kickHit))

  const density = (300 * 300) / (gridSize * gridSize)
  const lag = Math.round(lights.prism * 6)
  const delays = [0, lag, lag * 2]
  const alpha =
    0.011 *
    density *
    (1 + 1.2 * kickHit) *
    (1 + 0.45 * vis.peak) *
    Math.min(1, vis.spread / 0.15) *
    (0.45 + 0.55 * vis.spread)

  for (let c = 0; c < 3; c++) {
    gl.colorMask(c === 0, c === 1, c === 2, false)
    gl.uniform1f(u.uZ, zHistory[delays[c]])
    gl.uniform1f(u.uAlpha, alpha)
    gl.drawArrays(gl.POINTS, 0, gridSize * gridSize)
  }
  gl.colorMask(true, true, true, true)
  gl.disable(gl.BLEND)
}

// 2. Лучи и шлейф (radialBlur → feedback)
function drawFeedback(lights) {
  const source = ping ? feedbackA : feedbackB
  const target = ping ? feedbackB : feedbackA
  ping = !ping

  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo)
  gl.useProgram(feedback.p)
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D, scene.tex)
  gl.uniform1i(feedback.u.uNow, 0)
  gl.activeTexture(gl.TEXTURE1)
  gl.bindTexture(gl.TEXTURE_2D, source.tex)
  gl.uniform1i(feedback.u.uPrev, 1)
  gl.uniform2f(feedback.u.uRes, sceneWidth, sceneHeight)

  // Шлейф: насколько долго гаснет прошлый кадр
  gl.uniform1f(
    feedback.u.uDecay,
    Math.min(0.92, 0.35 + 0.5 * lights.trail + 0.08 * vis.peak)
  )

  // Лучи растут как квадрат громкости, Удар толкает их на бочке,
  // ноты с клавиш дают свой луч
  const kickHit = env.kick * 1.7 * lights.punch
  const music =
    (0.05 + 1.1 * vis.mid * vis.mid) * (1 + 0.6 * vis.peak) +
    0.7 * env.snare * lights.punch +
    vis.peak * (0.5 + 1.6 * vis.high + 0.8 * env.snare)
  const rays =
    Math.min(1, vis.spread / 0.3) * (music + 0.45 * kickHit) +
    2.6 * env.note +
    2.2 * env.heat
  gl.uniform1f(feedback.u.uRays, rays)
  gl.uniform1f(
    feedback.u.uLen,
    Math.min(
      0.98,
      0.76 + 0.2 * vis.peak + 0.12 * env.snare + 0.1 * vis.peak * vis.high
    )
  )
  gl.drawArrays(gl.TRIANGLES, 0, 3)

  return target
}

// 3. Яркость на экран: Свет — общий множитель (level2)
function drawScreen(target, lights) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  gl.viewport(0, 0, width, height)
  gl.useProgram(post.p)
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D, target.tex)
  gl.uniform1i(post.u.uTex, 0)
  gl.uniform2f(post.u.uRes, width, height)

  // Свет 0 — темнота. Нота — вспышка, звон — мерцание
  const bright = Math.min(1, lights.bright / 0.3) * (0.6 + 0.9 * lights.bright)
  const level =
    (0.04 + vis.mid * 2 + 0.9 * env.note + 0.35 * env.arp + 1.2 * env.heat) *
    (1 + 0.25 * vis.peak + 0.35 * vis.peak * vis.high)
  gl.uniform1f(post.u.uBright, level * bright)
  gl.uniform1f(post.u.uFlash, env.flash * 0.2 * bright)
  gl.uniform1f(post.u.uDot, vis.dot * Math.min(1, 0.25 + bright))
  gl.drawArrays(gl.TRIANGLES, 0, 3)
}

export { startVisual, resizeVisual }
