import * as Tone from 'tone'

import {
  BPM,
  TEMPO_MIN,
  TEMPO_MAX,
  chords,
  OCTAVE_MIN,
  OCTAVE_MAX,
  RECORD_BARS,
  samples,
  patches,
  pentatonic,
  presetNames
} from './tunes.js'
import {
  parts,
  loopBars,
  partAt,
  plays,
  arpEvery,
  heartbeatAt
} from './arrangement.js'
import { PolySynth } from './synth.js'
import { EffectsChain } from './effects.js'
import { clamp, euclid, volume } from './utilities.js'
import {
  getStore,
  updateStore,
  getVoice,
  updateVoice,
  getPatchStore,
  env,
  emit
} from './store.js'

// Узлы звука после входа: каналы, синтезаторы, барабаны, эффекты
let audio = null
let analyser = null
// Свет слушает партии до общего компрессора — подтягиваем до той же громкости
const LISTEN_GAIN = 2.5

// Звон держится на фа-диез (она есть во всех четырёх аккордах);
// вторую ноту над ней перемешивает кнопка «Перемешать звон»
let arpPattern = []

// Запись дорожками: у каждой дорожки свой звук (снимок ручек на момент
// записи), свой синтезатор и свои ноты в круге из четырёх тактов
const MAX_TRACKS = 4
let tracks = []
let trackCount = 0

// Зажатые клавиши: какая нота на самом деле звучит (с учётом октавы),
// когда нажата и пишется ли в запись
const heldKeys = new Map()

// Секвенсор нот: где он сейчас в своём рисунке
let sequencerIndex = 0
let sequencerDirection = 1

const synthIds = ['pad', 'bass', 'arp', 'lead']

// ВХОД

// Браузер разрешает звук только после нажатия, поэтому всё строится здесь
async function enter() {
  const { started, loading } = getStore()
  if (started || loading) return

  updateStore({ loading: true, loadError: false })

  try {
    await Tone.start()
    await buildAudio()
  } catch (error) {
    console.warn(error)
    updateStore({ loading: false, loadError: true })
    return
  }

  updateStore({ loading: false, started: true, helpOpen: true })
}

async function buildAudio() {
  const limiter = new Tone.Limiter(-1).toDestination()
  const compressor = new Tone.Compressor({
    threshold: -18,
    ratio: 3,
    attack: 0.01,
    release: 0.2
  }).connect(new Tone.Gain(1.7).connect(limiter))
  // Срез самого низа (ниже ~38 Гц): такие частоты маленькие динамики
  // ноутбука и телефона не играют, а только хрипят и «пердят»
  const master = new Tone.Filter({
    type: 'highpass',
    frequency: 38,
    rolloff: -24
  }).connect(compressor)
  Tone.getDestination().volume.value = -2

  // Анализ звука, как audioAnalysis в TouchDesigner. Свет слушает все
  // партии, кроме пэда: пэд отвечает за плотность вуали, а не за яркость
  analyser = new Tone.Analyser('fft', 2048)
  analyser.smoothing = 0
  const listen = new Tone.Gain(LISTEN_GAIN).connect(analyser)

  const channels = {}
  getStore().voices.forEach((voice) => {
    channels[voice.id] = new Tone.Channel(0).connect(master)
  })

  // Все голоса проходят через общую «плёнку» и общий зал,
  // поэтому звучат как один инструмент
  const tape = new Tone.Chebyshev(2).connect(master)
  tape.wet.value = 0.15
  const fx = new EffectsChain()
  fx.output.connect(tape)
  const space = new Tone.Reverb({ decay: 9, preDelay: 0.03, wet: 1 }).connect(
    master
  )
  // Эхо слышно и само по себе, и тонет в зале
  const echo = new Tone.FeedbackDelay('8n.', 0.35).connect(space)
  echo.connect(master)

  const sends = {}
  synthIds.forEach((id) => {
    channels[id].disconnect()
    channels[id].connect(fx.input)
    sends[id] = new Tone.Gain(0).connect(
      id === 'arp' || id === 'lead' ? echo : space
    )
    channels[id].connect(sends[id])
  })

  Object.keys(channels).forEach((id) => {
    if (id !== 'pad') channels[id].connect(listen)
  })

  // Sidechain: пэд и бас проседают на каждой бочке
  const padDuck = new Tone.Gain(1).connect(channels.pad)
  const bassDuck = new Tone.Gain(1).connect(channels.bass)

  // Четыре голоса — четыре патча одного и того же синтезатора.
  // Клавиши (lead) играют тем звуком, который открыт на панели синтезатора
  const patchStore = getPatchStore()
  const synths = {
    pad: new PolySynth(patchStore.pad, 6, padDuck),
    bass: new PolySynth(patchStore.bass, 2, bassDuck),
    arp: new PolySynth(patchStore.arp, 4, channels.arp),
    lead: new PolySynth(patchStore[getStore().editing], 6, channels.lead)
  }

  // Барабаны: зал для «Шлейфа», перегруз для «Удара»
  const hall = new Tone.Reverb({ decay: 6, wet: 1 }).connect(channels.drums)
  const drumSend = new Tone.Gain(0).connect(hall)
  const drive = new Tone.Distortion(0.2).connect(channels.drums)
  drive.connect(drumSend)
  const kit = new Tone.Players(samples.kit, {
    baseUrl: samples.baseUrl
  }).connect(drive)
  // Бочка идёт мимо зала и перегруза: в зале она гудит и «гремит»,
  // а сухая — короткий плотный удар
  kit.player('kick').disconnect()
  kit.player('kick').connect(channels.drums)

  // Удары «сердца» точки: отдельная тихая бочка, не зависит от секвенсора
  const heart = new Tone.Player({
    url: samples.baseUrl + samples.kit.kick
  }).connect(channels.bass)
  heart.volume.value = -6

  await Tone.loaded()
  await Promise.all([space.ready, hall.ready, fx.ready()])

  // Щелчок счёта для записи: короткий тихий «тик» мимо эффектов
  const click = new Tone.Synth({
    oscillator: { type: 'sine' },
    envelope: { attack: 0.001, decay: 0.04, sustain: 0, release: 0.02 },
    volume: -24
  }).toDestination()

  audio = {
    click,
    channels,
    tape,
    fx,
    sends,
    echo,
    synths,
    padDuck,
    bassDuck,
    kit,
    heart,
    drive,
    drumSend
  }

  applyLights()
  applyEffects()
  getStore().voices.forEach((voice) => applyVoice(voice.id))

  const transport = Tone.getTransport()
  transport.bpm.value = getStore().bpm
  transport.loop = true
  setLoop()
  shuffleArp()

  new Tone.Loop((time) => safely(tick, time), '16n').start(0)
  // Барабаны идут вдвое быстрее: шаг — 32-я на 82, то есть 16-я на 164
  new Tone.Loop((time) => safely(drumTick, time), '32n').start(0)
}

function safely(fn, time) {
  try {
    fn(time)
  } catch (error) {
    console.warn(error.message)
  }
}

// ВОСПРОИЗВЕДЕНИЕ

async function togglePlay() {
  if (!getStore().started) await enter()
  if (!audio) return

  const transport = Tone.getTransport()
  const playing = !getStore().playing

  if (playing) {
    transport.start('+0.1')
  } else {
    transport.pause()
    releaseSynths()
    if (getStore().recording) stopRecording()
  }

  // ▶ всегда запускает и круг; запись без круга включает только дорожки
  updateStore({ playing, circle: true, helpOpen: false })
}

function releaseSynths() {
  ;['bass', 'pad', 'arp'].forEach((id) => audio.synths[id].releaseAll())
}

// ЭФФЕКТЫ

function applyEffects() {
  if (!audio) return
  const { effects, clean } = getStore()
  audio.fx.apply(effects, clean)
}

function toggleEffect(id) {
  const { effects } = getStore()
  updateStore({
    effects: { ...effects, [id]: { ...effects[id], on: !effects[id].on } }
  })
  applyEffects()
}

function setEffectParam(id, key, value) {
  const { effects } = getStore()
  updateStore({
    effects: { ...effects, [id]: { ...effects[id], [key]: value } }
  })
  applyEffects()
}

// «Чистый звук»: только осцилляторы, фильтр и огибающие, без обработки
function toggleClean() {
  updateStore({ clean: !getStore().clean })
  applyEffects()
  applyLights()
}

// Круг: в Демо — вся композиция, иначе четыре такта
function setLoop() {
  const transport = Tone.getTransport()
  transport.loopStart = 0
  transport.loopEnd = loopBars(getStore().mode) + 'm'
}

// Демо: готовая композиция со сценами; выключила — снова свободная игра
async function setDemo(on) {
  if (!getStore().started) await enter()
  if (!audio) return

  const changes = { mode: on ? 'demo' : 'free' }

  // В Демо слышно всех: включаем голоса, которые молчали
  if (on) {
    changes.voices = getStore().voices.map((voice) => ({ ...voice, on: true }))
  }

  if (on) startAutopilot()
  else stopAutopilot()

  updateStore(changes)
  getStore().voices.forEach((voice) => applyVoice(voice.id))
  releaseSynths()
  setLoop()
  Tone.getTransport().position = 0

  if (on && !getStore().playing) togglePlay()
}

function getPosition() {
  if (!audio) return 0
  const transport = Tone.getTransport()
  return (transport.ticks / (transport.PPQ * 4)) % loopBars(getStore().mode)
}

function seek(bar) {
  if (!audio) return
  const transport = Tone.getTransport()
  transport.ticks = Math.round(bar * transport.PPQ * 4)
}

function jumpToScene(index) {
  if (getStore().mode !== 'demo' || !parts[index]) return
  seek(parts[index].from)
}

// СВЕТ → ЗВУК

// Одна функция переводит свойства света в параметры звука;
// визуал читает свет сам, в каждом кадре
function applyLights() {
  if (!audio) return

  const { bright, prism, punch, trail } = getStore().lights
  const ramp = (param, value) => param.rampTo(value, 0.08)

  // Свет открывает фильтр всех синтезаторов сразу, Призма разводит A и B
  synthIds.forEach((id) => {
    const synth = audio.synths[id]
    synth.light = Math.pow(2, (bright - 0.5) * 3.2)
    synth.prism = id === 'bass' ? prism * 0.3 : prism
    synth.apply()
  })

  // Шлейф: 0 — сухо, как в маленькой комнате; максимум — огромный зал.
  // «Чистый звук» убирает и его, и «плёнку»
  const { clean } = getStore()
  const wet = clean ? 0 : trail * trail
  ramp(audio.tape.wet, clean ? 0 : 0.15)
  ;['pad', 'arp', 'lead'].forEach((id) => ramp(audio.sends[id].gain, wet * 1.8))
  ramp(audio.sends.bass.gain, wet * 0.15)
  ramp(audio.drumSend.gain, wet * 0.7)
  ramp(audio.echo.feedback, 0.15 + trail * 0.45)

  // Удар: громкость и жёсткость барабанов
  const player = (name) => audio.kit.player(name)
  // Импульс — резкость, а не громкость: сколько барабанов, решает фейдер.
  // Ручка добавляет удару жёсткости (перегруз) и чуть выводит атаку вперёд
  const edge = (low, high) => low + (high - low) * punch
  ramp(player('kick').volume, edge(-14, -9))
  ramp(player('snare').volume, edge(-11.5, -6.5))
  ramp(player('hat').volume, edge(-18, -13))
  ramp(player('hatGhost').volume, edge(-30, -25))
  ramp(player('hatOpen').volume, edge(-21, -16))
  // Перегруз пересчитывает свою кривую при каждом изменении — только по делу
  const distortion = Math.round(punch * 70) / 100
  if (audio.drive.distortion !== distortion) audio.drive.distortion = distortion

  // Свет — общий свет: от 0 до 30% звук проявляется из тишины.
  // Автобаланс: если всё выкручено, общий уровень чуть опускается
  ramp(
    Tone.getDestination().volume,
    volume(Math.min(1, bright / 0.3), -40, -2) - getAutoBalance()
  )
}

function getAutoBalance() {
  const { bright, punch, trail } = getStore().lights
  return (
    Math.max(0, (punch + trail + Math.max(0, bright - 0.5)) / 2.5 - 0.55) * 10
  )
}

function setLight(id, value) {
  takeOver('lights', id)
  updateStore({ lights: { ...getStore().lights, [id]: clamp(value) } })
  applyLights()
}

function toggleBreathing(id) {
  const { breathing } = getStore()
  updateStore({ breathing: { ...breathing, [id]: !breathing[id] } })
}

// ГОЛОСА

function applyVoice(id) {
  if (!audio) return

  const voice = getVoice(id)
  const channel = audio.channels[id]
  channel.mute = !voice.on || voice.volume < 0.01

  // Громкость: 80% — как задумано, 100% — на 3 дБ громче, ниже — тише
  if (voice.volume >= 0.01) {
    channel.volume.rampTo(30 * Math.log10(voice.volume / 0.8), 0.05)
  }
}

function setVoiceVolume(id, value) {
  takeOver('voices', id)
  updateVoice(id, { volume: clamp(value) })
  applyVoice(id)
}

// ТЕМП

function setTempo(value) {
  const bpm = Math.round(clamp(value, TEMPO_MIN, TEMPO_MAX))
  updateStore({ bpm })
  if (!audio) return

  Tone.getTransport().bpm.rampTo(bpm, 0.2)
  // Эхо идёт в такт: пунктирная восьмая
  audio.echo.delayTime.rampTo((60 / bpm) * 0.75, 0.2)
}

function resetTempo() {
  setTempo(BPM)
}

// РИТМ

// Шаг круга: у любой партии нота ставится и убирается одинаково
function toggleStep(row, step) {
  takeOver('rings', row)
  const pattern = structuredClone(getStore().pattern)
  pattern[row][step] = pattern[row][step] ? 0 : 1
  updateStore({ pattern })
}

// Ставит или убирает ноту на шаге — когда ведёшь пальцем по свету,
// все шаги на пути получают одно и то же
function setStep(row, step, value) {
  takeOver('rings', row)
  const { pattern } = getStore()
  if (pattern[row][step] === value) return
  const next = structuredClone(pattern)
  next[row][step] = value
  updateStore({ pattern: next })
}

// Свет: «играть» — касание играет ноту, «сочинять» — ставит ноты на круг
// Яркость фона: только картинка, звук не меняется
const GLOW_LEVELS = [1, 0.55, 0.25]

function cycleGlow() {
  const index = GLOW_LEVELS.indexOf(getStore().glow)
  updateStore({ glow: GLOW_LEVELS[(index + 1) % GLOW_LEVELS.length] })
}

function toggleLightMode() {
  const { lightMode } = getStore()
  updateStore({ lightMode: lightMode === 'play' ? 'compose' : 'play' })
}

function changeStepCount(row, delta) {
  takeOver('rings', row)
  const pattern = structuredClone(getStore().pattern)
  const count = pattern[row].reduce((sum, hit) => sum + hit, 0)
  pattern[row] = euclid(clamp(count + delta, 0, 16))
  updateStore({ pattern })
}

function shuffleArp() {
  arpPattern = Array.from({ length: 8 }, () => Math.floor(Math.random() * 3))
  updateStore({ variation: getStore().variation + 1 })
}

// ПАРТИИ

const draw = (fn, time) => Tone.getDraw().schedule(fn, time)

function stepAt(time, division) {
  const transport = Tone.getTransport()
  const ticks = transport.getTicksAtTime(time)
  return Math.round(ticks / (transport.PPQ / division))
}

// Насколько громко голос на пульте: тише фейдер — слабее он двигает свет,
// как в TouchDesigner, где свет слышит только то, что реально звучит
function loudness(id) {
  const voice = getVoice(id)
  return voice.on ? Math.min(1.25, voice.volume / 0.8) : 0
}

// Каждая шестнадцатая: пэд, бас, звон и удары сердца
function tick(time) {
  const { mode, voices } = getStore()
  const s16 = stepAt(time, 4)
  const bar = Math.floor(s16 / 16) % loopBars(mode)
  const step = s16 % 16
  const part = partAt(bar, mode)
  const chordIndex = bar % 4
  const chord = chords[chordIndex]
  const voice = (id) => voices.find((v) => v.id === id)
  const drumsOn = plays(part, voice('drums'), mode)
  const s16Duration = Tone.Time('16n').toSeconds()

  // В Демо звон перемешивается сам каждые восемь тактов
  if (step === 0 && bar % 8 === 0 && mode === 'demo') draw(shuffleArp, time)

  // «Сердце» точки: тихая бочка в начале и в угасании Демо
  const beat = mode === 'demo' && heartbeatAt(bar, step)
  if (beat) {
    audio.heart.volume.setValueAtTime(beat.strong ? -2 : -8, time)
    audio.heart.start(time)
    draw(() => {
      env.heart = beat.strong ? 1 : 0.75
    }, time)
  }

  playSequencer(time, step, chord, s16Duration)
  click(time, step)
  if (!getStore().circle) return

  // В свободной игре бас, пэд и звон играет общий круг (ringTick),
  // здесь — только сцены Демо
  if (mode !== 'demo') return

  // Пэд: аккорд на каждый такт; с барабанами — громче
  if (step === 0 && plays(part, voice('pad'), mode) && !owned('pad')) {
    const root = Tone.Frequency(chord.root).transpose(12).toNote()
    audio.synths.pad.triggerAttackRelease(
      [root, ...chord.notes],
      s16Duration * 15.5,
      time,
      drumsOn ? 0.75 : 0.4
    )
    draw(() => emit('flash', 'pad'), time)
  }

  // Бас: одна нота на такт; в четвёртом такте с барабанами обрывается раньше
  if (step === 0 && plays(part, voice('bass'), mode) && !owned('bass')) {
    const gap = drumsOn && chordIndex === 3
    const seconds = s16Duration * (gap ? 10 : 15.5)
    audio.synths.bass.triggerAttackRelease(chord.root, seconds, time, 0.9)
    draw(() => bassLight(seconds), time)
  }

  // Звон: «тынь-тынь» по фа-диез, между ними — ноты аккорда
  if (!plays(part, voice('arp'), mode) || owned('arp')) return
  const every = arpEvery(part)
  if (step % every !== 0) return

  let note = 'F#5'
  if ((step / every) % 2 === 1 && plays(part, voice('bass'), mode)) {
    const pick = arpPattern[(chordIndex * 2 + Math.floor(step / 8)) % 8]
    note = Tone.Frequency(chord.notes[pick]).transpose(24).toNote()
  }
  audio.synths.arp.triggerAttackRelease(
    note,
    s16Duration * every * 0.9,
    time,
    every === 4 ? 0.55 : 0.7
  )
  draw(arpLight, time)
}

// Sidechain: громкость проваливается на бочке и за 0,2 с возвращается
function duck(gain, depth, time) {
  gain.gain.cancelScheduledValues(time)
  gain.gain.setValueAtTime(depth, time)
  gain.gain.linearRampToValueAtTime(1, time + 0.22)
}

// АВТОПИЛОТ ДЕМО
// Демо само ведёт инструмент, и это видно на пульте: фейдеры партий
// поднимаются, когда партия вступает, круг показывает ноты сцены, ручки
// света плавно крутятся к настроению сцены. Тронула ручку, фейдер или
// кольцо — Демо отпускает их, дальше ими управляешь ты. После Демо
// всё, чего ты не трогала, возвращается как было

const autopilot = {
  timer: null,
  saved: null,
  manual: { lights: new Set(), voices: new Set(), rings: new Set() }
}

// Что Демо показывает на круге: так часто, как сцена играет партию.
// Один оборот круга — полтакта, шаг — тридцать вторая
function sceneRings(part) {
  const empty = () => new Array(16).fill(0)
  const rings = { bass: empty(), pad: empty(), arp: empty() }
  if (part.voices.includes('pad')) rings.pad[0] = 1
  if (part.voices.includes('sub')) rings.bass[0] = 1
  if (part.voices.some((v) => v.startsWith('bells'))) {
    const every = arpEvery(part) * 2
    for (let s = 0; s < 16; s += every) rings.arp[s] = 1
  }
  return rings
}

function takeOver(kind, id) {
  if (getStore().mode === 'demo') autopilot.manual[kind].add(id)
}

function owned(row) {
  return getStore().mode === 'demo' && autopilot.manual.rings.has(row)
}

function startAutopilot() {
  const { lights, voices, pattern } = getStore()
  autopilot.saved = { lights, voices, pattern }
  Object.values(autopilot.manual).forEach((set) => set.clear())
  clearInterval(autopilot.timer)
  autopilot.timer = setInterval(stepAutopilot, 100)
}

function stopAutopilot() {
  clearInterval(autopilot.timer)
  autopilot.timer = null
  const { saved, manual } = autopilot
  if (!saved) return
  const { lights, voices, pattern } = getStore()

  const restoredLights = { ...lights }
  Object.keys(lights).forEach((id) => {
    if (!manual.lights.has(id)) restoredLights[id] = saved.lights[id]
  })
  const restoredPattern = { ...pattern }
  Object.keys(pattern).forEach((row) => {
    if (!manual.rings.has(row)) restoredPattern[row] = saved.pattern[row]
  })
  updateStore({
    lights: restoredLights,
    pattern: restoredPattern,
    voices: voices.map((voice) => {
      if (manual.voices.has(voice.id)) return voice
      const before = saved.voices.find((v) => v.id === voice.id)
      return { ...voice, volume: before.volume }
    })
  })
  autopilot.saved = null
  applyLights()
}

// Раз в 100 мс: подтягиваем ручки, фейдеры и круг к текущей сцене
function stepAutopilot() {
  const { mode, playing, lights, voices, pattern, breathing } = getStore()
  if (mode !== 'demo' || !playing || !audio) return
  const part = partAt(Math.floor(getPosition()), mode)
  const { manual } = autopilot
  const near = (from, to, rate) =>
    Math.abs(to - from) < 0.004 ? to : from + (to - from) * rate

  // Ручки света — плавно, за пару секунд
  const nextLights = { ...lights }
  Object.entries(part.lights).forEach(([id, target]) => {
    if (manual.lights.has(id) || breathing[id]) return
    nextLights[id] = near(lights[id], target, 0.09)
  })

  // Фейдеры: партия в сцене — 80%, нет её — уходит в ноль
  const nextVoices = voices.map((voice) => {
    if (voice.alwaysOn || manual.voices.has(voice.id)) return voice
    const target = plays(part, voice, mode) ? 0.8 : 0
    // вступает быстро, чтобы первая нота была слышна; уходит плавно
    const rate = target > voice.volume ? 0.35 : 0.12
    return { ...voice, volume: near(voice.volume, target, rate) }
  })

  // Круг: кольца баса, пэда и звона показывают, что играет сцена
  const rings = sceneRings(part)
  const nextPattern = { ...pattern }
  Object.keys(rings).forEach((row) => {
    if (!manual.rings.has(row)) nextPattern[row] = rings[row]
  })

  // Обновляем только то, что правда сдвинулось: меньше перерисовок панели
  const lightsMoved = Object.keys(nextLights).some(
    (id) => nextLights[id] !== lights[id]
  )
  const movedVoices = nextVoices.filter(
    (voice, i) => voice !== voices[i] && voice.volume !== voices[i].volume
  )
  const ringsMoved = Object.keys(rings).some(
    (row) =>
      nextPattern[row] !== pattern[row] &&
      nextPattern[row].join() !== pattern[row].join()
  )
  if (!lightsMoved && !movedVoices.length && !ringsMoved) return
  updateStore({
    lights: lightsMoved ? nextLights : lights,
    voices: movedVoices.length ? nextVoices : voices,
    pattern: ringsMoved ? nextPattern : pattern
  })
  if (lightsMoved) applyLights()
  movedVoices.forEach((voice) => applyVoice(voice.id))
}

// Бас — мотор света: пока его нота тянется, волны плывут быстрее
function bassLight(seconds) {
  env.bass = loudness('bass')
  env.bassHold = loudness('bass')
  env.bassUntil = performance.now() + seconds * 1000
  emit('flash', 'bass')
}

function arpLight() {
  env.arp = loudness('arp')
  emit('flash', 'arp')
}

// Сколько шагов до следующей ноты в кольце: столько нота и тянется
function stepsToNext(row, step) {
  for (let d = 1; d <= 16; d++) {
    if (row[(step + d) % 16]) return d
  }
  return 16
}

// Бас, пэд и звон по общему кругу: ноты берутся из аккорда такта,
// поэтому любая расстановка звучит в тональности
function ringTick(time, bar, step, s32Duration, only = null) {
  const { pattern } = getStore()
  const take = (row) => pattern[row][step] && (!only || only.has(row))
  const chordIndex = bar % 4
  const chord = chords[chordIndex]
  const length = (row) => s32Duration * stepsToNext(row, step)
  const drumsOn = getVoice('drums').on && pattern.kick.some(Boolean)

  if (getVoice('bass').on && take('bass')) {
    const seconds = length(pattern.bass) * 0.95
    audio.synths.bass.triggerAttackRelease(chord.root, seconds, time, 0.9)
    draw(() => bassLight(seconds), time)
  }

  if (getVoice('pad').on && take('pad')) {
    const root = Tone.Frequency(chord.root).transpose(12).toNote()
    audio.synths.pad.triggerAttackRelease(
      [root, ...chord.notes],
      length(pattern.pad) * 0.97,
      time,
      drumsOn ? 0.75 : 0.5
    )
    draw(() => {
      env.pad = loudness('pad')
      emit('flash', 'pad')
    }, time)
  }

  if (getVoice('arp').on && take('arp')) {
    // Нечётные удары звона — «тынь» по фа-диез, чётные — нота аккорда
    const index = pattern.arp.slice(0, step).filter(Boolean).length
    let note = 'F#5'
    if (index % 2 === 1) {
      const pick = arpPattern[(chordIndex * 2 + index) % 8]
      note = Tone.Frequency(chord.notes[pick]).transpose(24).toNote()
    }
    audio.synths.arp.triggerAttackRelease(
      note,
      Math.min(length(pattern.arp), s32Duration * 4) * 0.9,
      time,
      0.7
    )
    draw(arpLight, time)
  }
}

// Барабаны: 16 шагов круга = один быстрый такт драм-н-бейса
function drumTick(time) {
  const { mode, pattern } = getStore()
  const s32 = stepAt(time, 8)
  const bar = Math.floor(s32 / 32) % loopBars(mode)
  const step = s32 % 16
  const part = partAt(bar, mode)
  const s32Duration = Tone.Time('32n').toSeconds()
  const player = (name) => audio.kit.player(name)

  draw(() => updateStore({ step }), time)
  if (!getStore().circle) return
  // В Демо круг играет только те кольца, которые ты взяла себе
  if (mode !== 'demo') ringTick(time, bar, step, s32Duration)
  else ringTick(time, bar, step, s32Duration, autopilot.manual.rings)
  if (!plays(part, getVoice('drums'), mode)) return

  if (pattern.kick[step]) {
    player('kick').start(time)
    duck(audio.bassDuck, 0.3, time)
    duck(audio.padDuck, 0.15, time)
    draw(() => {
      env.kick = loudness('drums')
      emit('flash', 'drums')
    }, time)
  }

  if (pattern.snare[step]) {
    player('snare').start(time)
    draw(() => {
      env.snare = loudness('drums')
    }, time)
  }

  // Тихие шестнадцатые между хэтами, во «Вспышке» — дробь в конце такта.
  // Пустое кольцо хэта — тишина: ни тихих хэтов, ни дроби
  const hats = pattern.hat.some(Boolean)
  const roll =
    hats && part.voices.includes('fast') && step === 14 && bar % 2 === 1

  if (roll) {
    for (let i = 0; i < 4; i++) player('hatGhost').start(time + i * s32Duration)
    draw(() => {
      env.high = 1
    }, time)
  } else if (pattern.hat[step]) {
    player(step === 14 ? 'hatOpen' : 'hat').start(time)
    draw(() => {
      env.high = Math.max(env.high, 0.7)
    }, time)
  } else if (hats && step % 2 === 1) {
    player('hatGhost').start(time)
    draw(() => {
      env.high = Math.max(env.high, 0.3)
    }, time)
  }
}

// МЕЛОДИЯ

// Сдвиг октавы: клавиши те же, звучат выше или ниже
function shiftNote(note) {
  const { octave } = getStore()
  return octave
    ? Tone.Frequency(note)
        .transpose(12 * octave)
        .toNote()
    : note
}

// Нажала клавишу: нота звучит, пока держишь
function noteOn(note) {
  emit('key', note)
  const { started, playing, recording } = getStore()
  if (!started || !audio || heldKeys.has(note)) return

  const played = shiftNote(note)
  // Запись ждёт первую ноту: с неё и начинается круг записи
  if (recording && !playing) startRecordedLoop()
  heldKeys.set(note, {
    played,
    startedAt: Tone.immediate(),
    recordTicks: recording ? Tone.getTransport().ticks : null
  })
  if (!getVoice('lead').on) return

  audio.synths.lead.triggerAttack(played, Tone.immediate(), 0.8)
  // Касание — небольшая вспышка; дальше свет разгорается сам, пока держишь
  noteLight(0.3 + 0.7 * pitchHeight(played))
  emit('flash', 'lead')
}

// Отпустила: нота гаснет по огибающей
function noteOff(note) {
  const key = heldKeys.get(note)
  if (!key) return
  heldKeys.delete(note)
  if (!audio) return

  audio.synths.lead.triggerRelease(key.played, Tone.immediate())
  if (key.recordTicks !== null) recordNote(note, key)
}

function releaseAllKeys() {
  Array.from(heldKeys.keys()).forEach(noteOff)
}

// Нота — вспышка: облако раздувается, свет ярче
function noteLight(strength = 1) {
  env.burst = Math.min(1.6, env.burst + 0.2)
  env.lead = Math.max(env.lead, strength)
  env.note = Math.max(env.note, strength)
  env.flash = Math.max(env.flash, 0.3 * strength)
}

// Высота ноты от 0 (низко) до 1 (высоко): высокие ноты ярче,
// как высокий протяжный голос у Савичевой и Уикнда
function pitchHeight(note) {
  return clamp((Tone.Frequency(note).toMidi() - 55) / 30, 0, 1)
}

// За сколько гаснет нота клавиш: свет уходит вместе с ней
function getReleaseTime() {
  return audio ? audio.synths.lead.patch.aR : 0.6
}

// Накал для визуала: сильнее, чем дольше держишь и чем выше нота
function getHeat() {
  if (!audio || !heldKeys.size) return 0
  const patch = audio.synths.lead.patch
  const now = Tone.immediate()
  let heat = 0
  heldKeys.forEach((key) => {
    const grow = Math.min(
      1,
      (now - key.startedAt) / Math.max(0.05, patch.heatTime)
    )
    const pitch = Math.min(
      1,
      Math.max(0, (Tone.Frequency(key.played).toMidi() - 48) / 36)
    )
    heat = Math.max(heat, grow * (0.3 + 0.7 * pitch))
  })
  return heat * (0.4 + patch.heat)
}

function setKeyMode(keyMode) {
  releaseAllKeys()
  updateStore({ keyMode })
}

function shiftOctave(delta) {
  updateStore({
    octave: clamp(getStore().octave + delta, OCTAVE_MIN, OCTAVE_MAX)
  })
}

// СЕКВЕНСОР НОТ

function setSequencerMode(sequencerMode) {
  sequencerIndex = 0
  sequencerDirection = 1
  updateStore({ sequencerMode })
}

function setSequencerRate(sequencerRate) {
  updateStore({ sequencerRate })
}

// Ноты для секвенсора: зажатые клавиши, а если ничего не зажато —
// аккорд в две октавы. Случайный режим гуляет по пентатонике
function sequencerPool(chord) {
  if (heldKeys.size) {
    return Array.from(heldKeys.values())
      .map((key) => key.played)
      .sort((a, b) => Tone.Frequency(a).toMidi() - Tone.Frequency(b).toMidi())
  }
  const { octave } = getStore()
  return [12, 24].flatMap((shift) =>
    chord.notes.map((note) =>
      Tone.Frequency(note)
        .transpose(shift + 12 * octave)
        .toNote()
    )
  )
}

function nextSequencerNote(mode, pool) {
  const last = pool.length - 1

  if (mode === 'random') {
    // Случайная прогулка: чаще соседние ноты, иногда пауза
    if (Math.random() < 0.18) return null
    sequencerIndex = clamp(
      sequencerIndex + Math.round((Math.random() - 0.5) * 4),
      0,
      last
    )
    return pool[sequencerIndex]
  }

  if (mode === 'up') sequencerIndex = (sequencerIndex + 1) % pool.length
  if (mode === 'down')
    sequencerIndex = (sequencerIndex - 1 + pool.length) % pool.length
  if (mode === 'updown') {
    if (sequencerIndex >= last) sequencerDirection = -1
    if (sequencerIndex <= 0) sequencerDirection = 1
    sequencerIndex = clamp(sequencerIndex + sequencerDirection, 0, last)
  }
  return pool[Math.min(sequencerIndex, last)]
}

function playSequencer(time, step, chord, s16Duration) {
  const { sequencerMode, sequencerRate, octave } = getStore()
  if (sequencerMode === 'off' || step % sequencerRate !== 0) return
  if (!getVoice('lead').on) return

  const pool =
    sequencerMode === 'random' && !heldKeys.size
      ? pentatonic.map(({ note }) =>
          Tone.Frequency(note)
            .transpose(12 * octave)
            .toNote()
        )
      : sequencerPool(chord)
  const note = nextSequencerNote(sequencerMode, pool)
  if (!note) return

  audio.synths.lead.triggerAttackRelease(
    note,
    s16Duration * sequencerRate * 0.8,
    time,
    0.7
  )
  draw(() => {
    noteLight()
    emit('flash', 'lead')
  }, time)
}

// ЗАПИСЬ ДОРОЖКАМИ

function recordTicks() {
  return Tone.getTransport().PPQ * 4 * RECORD_BARS
}

// Каким каналом и каким светом звучит дорожка — как партия того же звука
const trackRoutes = {
  lead: 'lead',
  bass: 'bass',
  pad: 'pad',
  arp: 'arp'
}

function trackLight(track, seconds) {
  if (track.route === 'bass') return bassLight(seconds)
  if (track.route === 'arp') return arpLight()
  if (track.route === 'pad') {
    env.pad = loudness('pad')
    return emit('flash', 'pad')
  }
  noteLight()
  emit('flash', 'lead')
}

// Имя звука: голос группы или свой звук
function soundName(id) {
  const custom = getStore().customSounds.find((sound) => sound.id === id)
  return custom ? custom.name : presetNames[id]
}

// Свой звук звучит каналом и светом того голоса, из которого его накрутили
function soundBase(id) {
  const custom = getStore().customSounds.find((sound) => sound.id === id)
  return custom ? custom.base : id
}

// Сводка для интерфейса: чипы дорожек
function publishTracks() {
  updateStore({
    tracks: tracks.map(({ id, name, notes, muted }) => ({
      id,
      name,
      count: notes.length,
      muted,
      // где ноты стоят на круге из четырёх тактов (доли от 0 до 1)
      notes: notes.map((note) => ({
        at: note.ticks / recordTicks(),
        length: note.length / recordTicks()
      }))
    }))
  })
}

// Дорожка для звука, которым сейчас играют клавиши: есть — дописываем,
// нет — новая со снимком ручек
function trackForRecording() {
  const { editing } = getStore()
  const existing = tracks.find((track) => track.sound === editing)
  if (existing) return existing
  if (tracks.length >= MAX_TRACKS) return null

  const route = trackRoutes[soundBase(editing)] || 'lead'
  const patch = structuredClone(getPatchStore()[editing])
  const track = {
    id: ++trackCount,
    sound: editing,
    name: soundName(editing),
    route,
    patch,
    synth: new PolySynth(patch, 6, audio.channels[route]),
    notes: [],
    muted: false,
    part: null
  }
  tracks.push(track)
  return track
}

// Нота записывается, когда её отпустили: тогда известна длина
function recordNote(note, key) {
  const track = getStore().recordingTrack
    ? tracks.find((t) => t.id === getStore().recordingTrack)
    : null
  if (!track) return
  const transport = Tone.getTransport()
  const loop = recordTicks()
  // Начало выравниваю по шестнадцатым, чтобы запись попадала в ритм
  const grid = transport.PPQ / 4
  const ticks = (Math.round((key.recordTicks % loop) / grid) * grid) % loop
  let length = transport.ticks - key.recordTicks
  if (length < 0) length += loop

  track.notes.push({
    ticks,
    length: Math.max(grid / 2, Math.min(loop, length)),
    key: note,
    play: key.played
  })
  buildTrackPart(track)
  publishTracks()
}

function buildTrackPart(track) {
  if (track.part) {
    track.part.dispose()
    track.part = null
  }
  if (!track.notes.length) return

  track.part = new Tone.Part(
    (time, note) => {
      if (track.muted) return
      // Ноту, которую ты прямо сейчас пишешь, не повторяем поверх
      if (heldKeys.has(note.key) && getStore().recordingTrack === track.id) {
        return
      }
      const seconds = Tone.Ticks(note.length).toSeconds()
      track.synth.triggerAttackRelease(note.play, seconds, time, 0.7)
      draw(() => {
        trackLight(track, seconds)
        emit('key', note.key)
      }, time)
    },
    track.notes.map((note) => [note.ticks + 'i', note])
  )
  track.part.loop = true
  track.part.loopEnd = RECORD_BARS + 'm'
  track.part.start(0)
}

// Первая нота записи без круга: запускаем время с начала круга
function startRecordedLoop() {
  const transport = Tone.getTransport()
  transport.stop()
  transport.position = 0
  // Старт чуть позже остановки, иначе остановка отменит его
  transport.start('+0.02')
  updateStore({ playing: true })
}

async function toggleRecording() {
  if (getStore().recording) return stopRecording()
  if (!getStore().started) await enter()
  if (!audio) return

  const track = trackForRecording()
  if (!track) {
    updateStore({ recordNote: 'уже 4 дорожки — сотри одну крестиком' })
    return
  }
  const { playing, recordCircle } = getStore()
  updateStore({
    recording: true,
    recordingTrack: track.id,
    recordNote: '',
    // Без круга играют только дорожки и щелчок счёта
    circle: recordCircle
  })
  publishTracks()
  if (recordCircle && !playing) togglePlay()
}

function stopRecording() {
  releaseAllKeys()
  const track = tracks.find((t) => t.id === getStore().recordingTrack)
  // Пустая дорожка не нужна
  if (track && !track.notes.length) removeTrack(track.id)
  updateStore({ recording: false, recordingTrack: null })
  publishTracks()
}

function toggleRecordCircle() {
  const recordCircle = !getStore().recordCircle
  updateStore({ recordCircle })
  if (getStore().recording) updateStore({ circle: recordCircle })
}

function toggleTrack(id) {
  const track = tracks.find((t) => t.id === id)
  if (!track) return
  track.muted = !track.muted
  if (track.muted) track.synth.releaseAll()
  publishTracks()
}

// Сдвинуть дорожку по кругу на целые шестнадцатые: так её можно
// поставить раньше или позже относительно других дорожек
function shiftTrack(id, sixteenths) {
  const track = tracks.find((t) => t.id === id)
  if (!track || !sixteenths) return
  const loop = recordTicks()
  const step = Tone.getTransport().PPQ / 4
  track.notes.forEach((note) => {
    note.ticks = (((note.ticks + sixteenths * step) % loop) + loop) % loop
  })
  buildTrackPart(track)
  publishTracks()
}

// Где сейчас время на круге дорожек (0…1), для бегущей линии
function getLoopProgress() {
  if (!audio || !getStore().playing) return null
  const loop = recordTicks()
  return (Tone.getTransport().ticks % loop) / loop
}

function removeTrack(id) {
  const track = tracks.find((t) => t.id === id)
  if (!track) return
  if (track.part) track.part.dispose()
  track.synth.releaseAll()
  setTimeout(() => track.synth.dispose(), 3000)
  tracks = tracks.filter((t) => t.id !== id)
  if (getStore().recordingTrack === id) {
    updateStore({ recording: false, recordingTrack: null })
  }
  publishTracks()
}

// Щелчок счёта: пока пишешь, тихо отбивает четверти, первую — выше
function click(time, step) {
  if (!getStore().recording || step % 4 !== 0) return
  audio.click.triggerAttackRelease(step === 0 ? 'C6' : 'G5', 0.02, time, 0.6)
}

// ПАНЕЛЬ СИНТЕЗАТОРА

// Выбрала звук на панели — клавиши играют им
function setEditing(editing) {
  releaseAllKeys()
  updateStore({ editing })
  if (audio) audio.synths.lead.setPatch(getPatchStore()[editing])
}

// Звук «Пэд» на панели — это и пэд в круге, и клавиши: обновляем всех
function applyPatch(patch) {
  if (!audio) return
  Object.values(audio.synths).forEach((synth) => {
    if (synth.patch === patch) synth.apply()
  })
}

function setPatchParam(key, value) {
  const { editing, patchVersion } = getStore()
  const patch = getPatchStore()[editing]
  patch[key] = value
  applyPatch(patch)
  updateStore({ patchVersion: patchVersion + 1 })
}

// СВОИ ЗВУКИ

const MAX_CUSTOM = 6
let customCount = 0
// Каким был свой звук в момент сохранения — к этому его и сбрасывает «Сброс»
const customOriginals = {}

// Сохранить то, что сейчас накручено, как новый звук клавиш
function saveSound() {
  const { editing, customSounds } = getStore()
  if (customSounds.length >= MAX_CUSTOM) return
  const id = 'custom' + ++customCount
  const patch = structuredClone(getPatchStore()[editing])
  getPatchStore()[id] = patch
  customOriginals[id] = structuredClone(patch)
  updateStore({
    customSounds: [
      ...customSounds,
      { id, name: 'Свой ' + customCount, base: soundBase(editing) }
    ]
  })
  setEditing(id)
}

function renameSound(id, name) {
  updateStore({
    customSounds: getStore().customSounds.map((sound) =>
      sound.id === id ? { ...sound, name: name.slice(0, 16) } : sound
    )
  })
}

// Удалить свой звук. Записанные им дорожки остаются: у них свой снимок звука
function removeSound(id) {
  const { editing, customSounds } = getStore()
  updateStore({ customSounds: customSounds.filter((sound) => sound.id !== id) })
  delete getPatchStore()[id]
  delete customOriginals[id]
  if (editing === id) setEditing('lead')
}

function resetPatch() {
  const { editing, patchVersion } = getStore()
  const patch = getPatchStore()[editing]
  Object.assign(
    patch,
    structuredClone(patches[editing] || customOriginals[editing])
  )
  applyPatch(patch)
  updateStore({ patchVersion: patchVersion + 1 })
}

// АНАЛИЗ ЗВУКА ДЛЯ ВИЗУАЛА

// Уровень полосы частот в дБ
function bandLevel(low, high) {
  if (!analyser) return -100
  const bins = analyser.getValue()
  const hz = Tone.getContext().sampleRate / 2 / bins.length
  let sum = 0
  let count = 0
  for (let i = Math.floor(low / hz); i < Math.floor(high / hz); i++) {
    sum += Math.pow(10, bins[i] / 20)
    count++
  }
  return 20 * Math.log10(sum / count + 1e-9)
}

// Для проверок: доступ к звуковому графу
const getAudio = () => audio

export {
  getAudio,
  enter,
  togglePlay,
  setDemo,
  getPosition,
  seek,
  jumpToScene,
  applyLights,
  getAutoBalance,
  setLight,
  toggleBreathing,
  setVoiceVolume,
  setTempo,
  resetTempo,
  toggleStep,
  setStep,
  toggleLightMode,
  changeStepCount,
  shuffleArp,
  noteOn,
  noteOff,
  releaseAllKeys,
  getHeat,
  getReleaseTime,
  setKeyMode,
  shiftOctave,
  setSequencerMode,
  setSequencerRate,
  toggleRecording,
  toggleRecordCircle,
  toggleTrack,
  removeTrack,
  toggleEffect,
  setEffectParam,
  shiftTrack,
  getLoopProgress,
  cycleGlow,
  saveSound,
  renameSound,
  removeSound,
  soundName,
  toggleClean,
  setEditing,
  setPatchParam,
  resetPatch,
  bandLevel
}
