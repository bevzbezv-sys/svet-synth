import {
  pointsVert,
  pointsFrag,
  quadVert,
  fbFrag,
  postFrag
} from './shaders.js'
import { parts, partAt } from './arrangement.js'
import { getStore, env } from './store.js'
import {
  getPosition,
  bandLevel,
  getHeat,
  getReleaseTime
} from './controller.js'
import { updateBreathing, decayEnvelopes } from './automation.js'
import { clamp, ease, smooth, burst } from './utilities.js'

// Визуал «Свет»: облако точек, как в TouchDesigner. Каждый кадр читает
// свойства света из store и события звука из env

let gl = null
let canvas = null
let points, feedback, post
let gridBuffer, quadBuffer, gridSize

// Качество картинки подстраивается под компьютер: если кадры идут медленно
// (например, выключено аппаратное ускорение), свет рисуется проще —
// меньше точек и меньше разрешение, чтобы не тормозили звук и ручки
// Ступени мягкие: картинка не должна рассыпаться на пиксели
const QUALITY = [
  { dpr: 1.5, scene: 1, grid: 1 },
  { dpr: 1, scene: 0.9, grid: 0.9 },
  { dpr: 1, scene: 0.8, grid: 0.75 }
]
let quality = 0
// Глубина: дымка, расфокус, ореол и виньетка (0 — плоско, 1 — объём)
const DEPTH = 1

const pace = { time: 0, frames: 0 }
let scene, feedbackA, feedbackB
let width = 0
let height = 0
let sceneWidth = 0
let sceneHeight = 0

// Уровень средних частот, при котором свет горит вполсилы:
// все голоса вместе дают около половины, громкая высокая нота — больше единицы
const MID_REFERENCE = -61

// Что слышит анализ: средние частоты (пэд, звон, мелодия) и высокие (хэты)
const listen = { mid: 0, peak: -55, high: 0, highPeak: -65 }

// Форма облака: размер, волны, кульминация, раскрытие и точка в центре
// play — как давно и как много ты играешь сама (клавиши, касания света)
const vis = {
  play: 0,
  energy: 0,
  grow: 0.8,
  peak: 0,
  wave: 0,
  spread: 0,
  dot: 0,
  mid: 0.3,
  high: 0,
  // Мотор баса: держится, пока тянется нота
  bassMotor: 0,
  // Сколько звона на круге: разворачивает вуаль
  chimes: 0,
  // Плотность вуали от пэда
  density: 0.5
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
  const dpr = Math.min(devicePixelRatio || 1, QUALITY[quality].dpr)
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  if (!w || !h) return

  width = Math.floor(w * dpr)
  height = Math.floor(h * dpr)
  if (canvas.width === width && canvas.height === height) return

  canvas.width = width
  canvas.height = height
  // Облако считается в меньшем разрешении: так быстрее, а свет и так мягкий
  const scale = (w < 700 ? 0.6 : 0.75) * QUALITY[quality].scene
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

  buildGrid()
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

// Сетка точек облака; при низком качестве точек меньше
function buildGrid() {
  const base = innerWidth < 700 ? 200 : 300
  gridSize = Math.round(base * QUALITY[quality].grid)
  const grid = new Float32Array(gridSize * gridSize * 2)
  for (let y = 0, k = 0; y < gridSize; y++) {
    for (let x = 0; x < gridSize; x++) {
      grid[k++] = x / (gridSize - 1)
      grid[k++] = y / (gridSize - 1)
    }
  }
  if (!gridBuffer) gridBuffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, gridBuffer)
  gl.bufferData(gl.ARRAY_BUFFER, grid, gl.STATIC_DRAW)
}

// Следим за скоростью кадров: три секунды подряд медленнее ~30 кадров
// в секунду — снижаем качество на ступень (обратно не поднимаем,
// чтобы картинка не прыгала туда-сюда)
function watchPace(raw) {
  if (document.hidden || raw <= 0) return
  pace.time += Math.min(raw, 2)
  pace.frames++
  if (pace.time < 3) return
  const average = pace.time / pace.frames
  pace.time = 0
  pace.frames = 0
  if (average > 1 / 30 && quality < QUALITY.length - 1) {
    quality++
    buildGrid()
    canvas.width = 0
    resizeVisual()
  }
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

// Насколько заполнен общий круг: есть ли там хоть что-то звучащее, сколько
// плотность от пэда (нот на кольце и фейдер) и где фейдер звона:
// внизу вуаль узкая, на середине — как сцена «Свет» в Демо,
// на максимуме — как «Вспышка»
function ringFill(voices) {
  const { pattern } = getStore()
  const on = (id) => {
    const voice = voices.find((v) => v.id === id)
    return voice && voice.on && voice.volume > 0.01
  }
  const count = (row) => pattern[row].filter(Boolean).length
  const drums = on('drums') ? count('kick') + count('snare') + count('hat') : 0
  const tones = ['bass', 'pad', 'arp'].reduce(
    (sum, id) => sum + (on(id) ? count(id) : 0),
    0
  )
  return {
    any: drums + tones > 0,
    pad: on('pad') ? Math.min(1, count('pad') / 4) : 0,
    // звон: если на круге есть его ноты, вуалью правит фейдер звона
    // пэд: плотность вуали — нот на круге и громкость фейдера
    density: on('pad')
      ? (Math.min(1, count('pad') / 2) *
          voices.find((v) => v.id === 'pad').volume) /
        0.8
      : 0,
    arp:
      on('arp') && count('arp') > 0
        ? voices.find((v) => v.id === 'arp').volume
        : 0
  }
}

// Где свет в жизни: в свободной игре облако раскрывается от числа голосов,
// в Демо — по сценарию: точка → удары сердца → волны → … → обратно в точку
function updateShape(dt) {
  const { started, playing, mode, voices, bpm } = getStore()
  const position = started ? getPosition() : 0
  const part = started ? partAt(Math.floor(position), mode) : parts[0]
  const progress = (position - part.from) / (part.to - part.from)

  // Звон разворачивает саму вуаль, как Демо от «Роста» к «Вспышке»:
  // больше нот звона на круге — крупнее волны и шире ткань света
  const freePlay = mode !== 'demo'
  const chimes = freePlay && playing ? ringFill(voices).arp : 0
  vis.chimes = ease(vis.chimes, chimes, 1.2, dt)
  // Нижняя половина фейдера звона раскрывает вуаль до «Света»,
  // верхняя разворачивает её крупными волнами до «Вспышки»
  const chimesWide = clamp(vis.chimes / 0.5)
  const chimesWave = clamp((vis.chimes - 0.5) / 0.5)
  vis.grow = ease(
    vis.grow,
    part.grow *
      (1 +
        0.35 * env.note +
        0.25 * env.heat +
        0.15 * vis.energy +
        0.17 * chimesWave),
    6,
    dt
  )
  // Своей игрой можно дойти до «Вспышки»: частые ноты и долгий накал
  // раскачивают крупные волны и кульминацию, как в Демо
  const energy = Math.min(1, 0.7 * env.burst + 0.9 * env.heat)
  vis.energy = ease(vis.energy, energy, energy > vis.energy ? 3 : 0.6, dt)
  const wave = freePlay
    ? Math.max(part.wave, vis.energy, chimesWave)
    : part.wave
  const peak = freePlay
    ? Math.max(part.peak || 0, vis.energy, chimesWave)
    : part.peak || 0
  vis.wave = ease(vis.wave, wave, 1.5, dt)
  vis.peak = ease(vis.peak, peak, 1.5, dt)

  const barSeconds = 240 / bpm
  const partSeconds = (part.to - part.from) * barSeconds
  const seconds = progress * partSeconds
  const ring = ringFill(voices)
  // Пэд — плотность вуали: гуще или прозрачнее, яркость не трогает.
  // В Демо пэд играет всегда, плотность ведёт его фейдер
  const padVolume = voices.find((v) => v.id === 'pad').volume / 0.8
  vis.density = ease(
    vis.density,
    mode !== 'demo' ? ring.density : padVolume * 0.5,
    2,
    dt
  )
  let spread = 1
  let dot = 0

  if (!started) {
    // До входа: из точки едва проступает тонкая вуаль и медленно дышит —
    // «из ничего рождается свет»
    spread = 0.22 + 0.08 * Math.sin(performance.now() / 1600)
    dot = 0.4
  } else if (mode !== 'demo') {
    // Облако раскрывается от круга и от твоих нот: что-то стоит на круге —
    // свет вырос из точки; звон разворачивает его сильнее всех, пэд —
    // немного; круг пуст и ты молчишь — через пару секунд снова точка
    const fromRing =
      playing && ring.any ? Math.min(1, 0.5 + 0.5 * chimesWide) : 0
    spread = Math.max(fromRing, 0.9 * vis.play)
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

  // Шлейф решает и то, как быстро облако раскрывается и сворачивается в точку:
  // мало — свет выпрыгивает и прячется мгновенно, много — дышит медленно
  const trail = getStore().lights.trail
  vis.spread = ease(vis.spread, spread, 10 - 8.5 * trail, dt)
  // Без музыки нота зажигает точку
  vis.dot =
    (dot + 1.3 * env.note + 1.5 * env.heat) * (1 - smooth(vis.spread / 0.3))
}

// Как в TouchDesigner: яркость идёт за средними частотами почти без задержки
function updateListening(dt) {
  const { started, playing } = getStore()
  const live = started && playing

  // Как в TouchDesigner (level2: brightness = mid): яркость идёт прямо за
  // мощностью средних частот — голоса, мелодии, пэда. Без привыкания:
  // пока звук громкий, свет держится ярким, тянущаяся нота слепит белым.
  // Проверено по видео Светы: яркость повторяет мощность 300–3500 Гц
  // почти без задержки (корреляция 0,76)
  const raw = started ? bandLevel(300, 3500) : -100
  const power = Math.pow(10, ((raw - MID_REFERENCE) / 10) * 0.75)
  listen.mid = ease(listen.mid, Math.min(2.6, power), 25, dt)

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
  const raw = (now - last) / 1000
  const dt = Math.min(0.05, raw)
  watchPace(raw)
  last = now
  const t = (now - start) / 1000
  const { started, playing, lights } = getStore()

  updateBreathing(dt)
  decayEnvelopes(dt)
  // Накал не затухает сам: он держится, пока держишь ноту
  // Свет разгорается вместе с нотой и уходит вслед за звуком:
  // гаснет за то же время, что и затухание ноты (R огибающей)
  const heat = getHeat()
  const fade = 2.5 / Math.max(0.05, getReleaseTime())
  env.heat = ease(env.heat, heat, heat > env.heat ? 8 : fade, dt)
  // Пока играешь — облако открыто; тишина — медленно сворачивается в точку
  const playingNotes = env.lead > 0.15 || env.heat > 0.02
  vis.play = playingNotes
    ? ease(vis.play, 1, 4, dt)
    : ease(vis.play, 0, 1.4 - 1.25 * getStore().lights.trail, dt)
  updateShape(dt)
  updateListening(dt)
  resizeVisual()

  // Скорость шума: чем больше событий в музыке, тем быстрее течёт облако
  // Скорость волн: бочка и бас сильнее всего разгоняют течение облака,
  // как fmsd → speed в сети TouchDesigner
  const events =
    env.kick * 1.9 +
    env.snare +
    env.bass * 1.2 +
    vis.bassMotor * 1.6 +
    env.lead * 0.8
  const holding = performance.now() < env.bassUntil ? env.bassHold : 0
  vis.bassMotor = ease(vis.bassMotor, holding, 4, dt)
  const moving = playing || !started || vis.play > 0.05 ? 1 : 0
  zPosition +=
    dt *
    (0.04 + 0.22 * events + 0.08 * vis.peak) *
    (0.3 + 0.7 * vis.spread) *
    moving
  zScale += dt * (0.1 + 0.5 * env.high)
  zHistory.unshift(zPosition)
  zHistory.pop()

  drawPoints(t, lights)
  const twins = effectTwins(t)
  const target = drawFeedback(lights, twins)
  drawScreen(target, lights, twins, t)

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

  gl.uniformMatrix4fv(u.uMVP, false, mvp)
  gl.uniform1f(u.uGrow, vis.grow)
  gl.uniform1f(u.uSpread, vis.spread)
  gl.uniform1f(u.uWave, vis.wave)
  gl.uniform1f(u.uScaleZ, zScale)
  gl.uniform1f(u.uPx, sceneHeight * 0.0045)
  // Плотность (пэд) — ткань вуали: редкая — гладкий тонкий шёлк с парой
  // складок, плотная — тяжёлая ткань с множеством складок и слоёв
  gl.uniform1f(u.uDensity, vis.density)
  gl.uniform1f(u.uDepth, DEPTH)

  const density = (300 * 300) / (gridSize * gridSize)
  const lag = Math.round(lights.prism * 6)
  const delays = [0, lag, lag * 2]
  const alpha =
    0.011 *
    density *
    (1 + 0.45 * vis.peak) *
    Math.min(1, vis.spread / 0.15) *
    (0.45 + 0.55 * vis.spread)

  for (let c = 0; c < 3; c++) {
    gl.colorMask(c === 0, c === 1, c === 2, false)
    gl.uniform1f(u.uChannel, c)
    gl.uniform1f(u.uZ, zHistory[delays[c]])
    gl.uniform1f(u.uAlpha, alpha)
    gl.drawArrays(gl.POINTS, 0, gridSize * gridSize)
  }
  gl.colorMask(true, true, true, true)
  gl.disable(gl.BLEND)
}

// СВЕТОВЫЕ ДВОЙНИКИ ЭФФЕКТОВ: каждый эффект звука виден и в свете.
// «Чистый звук» — чистый свет
function effectTwins(t) {
  const { effects, clean } = getStore()
  const amount = (id, key = 'mix') =>
    !clean && effects[id].on ? effects[id][key] : 0
  const twins = {
    pixel: 0,
    grain: 0,
    warm: 0,
    tear: 0,
    flicker: 1,
    double: 0,
    phase: 0,
    phaseRate: 0,
    zoom: 0.997,
    decay: 0,
    blur: 0
  }

  // Восьмибитка: чем меньше бит, тем крупнее пиксели
  const crush = amount('crusher')
  if (crush)
    twins.pixel =
      (2 + (12 - effects.crusher.bits) * 2.4) *
      crush *
      (canvas.width / Math.max(1, canvas.clientWidth))

  // Сатурация: тепло и зерно, как на плёнке
  const saturation = amount('saturation') * effects.saturation.drive
  twins.warm = Math.min(1, saturation * 1.6)
  twins.grain = saturation * 0.22

  // Кольцевая: строки рвутся, свет мелко мерцает в такт её частоте
  const ring = amount('ring')
  if (ring) {
    const rate = 3 + (effects.ring.frequency / 2000) * 22
    twins.tear = ring * 0.03
    twins.flicker =
      1 -
      ring * 0.45 * (0.5 + 0.5 * Math.sign(Math.sin(t * rate * Math.PI * 2)))
  }

  // Хорус: облако двоится и покачивается со скоростью хоруса
  const chorus = amount('chorus') * effects.chorus.depth
  twins.double =
    chorus *
    0.025 *
    (0.6 + 0.4 * Math.sin(t * effects.chorus.rate * Math.PI * 2))

  // Фейзер: цветовые волны плывут со скоростью фейзера
  twins.phase = amount('phaser') * effects.phaser.depth
  twins.phaseRate = effects.phaser.rate * 0.25

  // Задержка: след вспышек расходится кругами-отголосками
  const delay = amount('delay')
  twins.zoom = 0.997 - delay * (0.004 + 0.012 * effects.delay.feedback)
  twins.decay = delay * effects.delay.feedback * 0.12

  // Реверб: длинный мягкий шлейф
  const reverb = amount('reverb')
  twins.decay += reverb * (0.03 + 0.04 * Math.min(1, effects.reverb.decay / 8))
  twins.blur = reverb * 0.7

  return twins
}

// 2. Лучи и шлейф (radialBlur → feedback)
function drawFeedback(lights, twins) {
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
    Math.min(0.97, 0.35 + 0.5 * lights.trail + 0.08 * vis.peak + twins.decay)
  )
  gl.uniform1f(feedback.u.uZoom, twins.zoom)
  gl.uniform1f(feedback.u.uBlur, twins.blur)

  // Лучи растут как квадрат громкости, Удар толкает их на бочке,
  // ноты с клавиш дают свой луч
  const music =
    (0.05 + 1.1 * vis.mid * vis.mid) * (1 + 0.6 * vis.peak) +
    // резкая вспышка ярче, но короче — света за удар примерно столько же
    0.7 * env.snare * (0.6 + 0.8 * lights.punch) +
    vis.peak * (0.5 + 1.6 * vis.high + 0.8 * env.snare)
  const rays =
    Math.min(1, vis.spread / 0.3) * music + 2.6 * env.note + 2.2 * env.heat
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

// Хэт — мелкое мерцание света, как дыхание
function shimmer(t) {
  return 1 + 0.14 * env.high * Math.sin(t * 47) * Math.sin(t * 13)
}

// 3. Яркость на экран: Свет — общий множитель (level2)
function drawScreen(target, lights, twins, t) {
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
    (0.04 +
      0.7 * vis.spread +
      vis.mid * 2 +
      0.9 * env.note +
      1.1 * env.arp +
      2.2 * env.heat) *
    (1 + 0.25 * vis.peak + 0.35 * vis.peak * vis.high) *
    shimmer(t)
  // Яркость фона (кнопка на свету) приглушает только картинку
  const glow = getStore().glow || 1
  gl.uniform1f(post.u.uBright, level * bright * twins.flicker)
  gl.uniform1f(post.u.uGlow, glow)
  gl.uniform1f(post.u.uTime, t)
  gl.uniform1f(post.u.uDepth, DEPTH)
  gl.uniform1f(post.u.uPixel, twins.pixel)
  gl.uniform1f(post.u.uGrain, twins.grain)
  gl.uniform1f(post.u.uWarm, twins.warm)
  gl.uniform1f(post.u.uTear, twins.tear)
  gl.uniform1f(post.u.uDouble, twins.double)
  gl.uniform1f(post.u.uPhase, twins.phase)
  gl.uniform1f(post.u.uPhaseRate, twins.phaseRate)
  gl.uniform1f(post.u.uFlash, env.flash * 0.2 * bright)
  gl.uniform1f(post.u.uDot, vis.dot * Math.min(1, 0.25 + bright))
  gl.drawArrays(gl.TRIANGLES, 0, 3)
}

export { startVisual, resizeVisual, getQuality }

function getQuality() {
  return quality
}
