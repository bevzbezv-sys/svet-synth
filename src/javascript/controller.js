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
  patches
} from './tunes.js'
import {
  parts,
  loopBars,
  partAt,
  plays,
  arpEvery,
  heartbeatAt
} from './arrangement.js'
import { EngineSynth } from './engine.js'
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

// Звон держится на фа-диез (она есть во всех четырёх аккордах);
// вторую ноту над ней перемешивает кнопка «Перемешать звон»
let arpPattern = []

// Запись мелодии: ноты с местом в круге из четырёх тактов
let recordedNotes = []
let recordedPart = null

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
  const master = new Tone.Compressor({
    threshold: -18,
    ratio: 3,
    attack: 0.01,
    release: 0.2
  }).connect(new Tone.Gain(1.7).connect(limiter))
  Tone.getDestination().volume.value = -2

  // Анализ звука, как audioAnalysis в TouchDesigner
  analyser = new Tone.Analyser('fft', 2048)
  analyser.smoothing = 0
  limiter.connect(analyser)

  const channels = {}
  getStore().voices.forEach((voice) => {
    channels[voice.id] = new Tone.Channel(0).connect(master)
  })

  // Все голоса проходят через общую «плёнку» и общий зал,
  // поэтому звучат как один инструмент
  const tape = new Tone.Chebyshev(2).connect(master)
  tape.wet.value = 0.15
  const space = new Tone.Reverb({ decay: 9, preDelay: 0.03, wet: 1 }).connect(
    master
  )
  // Эхо слышно и само по себе, и тонет в зале
  const echo = new Tone.FeedbackDelay('8n.', 0.35).connect(space)
  echo.connect(master)

  const sends = {}
  synthIds.forEach((id) => {
    channels[id].disconnect()
    channels[id].connect(tape)
    sends[id] = new Tone.Gain(0).connect(
      id === 'arp' || id === 'lead' ? echo : space
    )
    channels[id].connect(sends[id])
  })

  // Sidechain: пэд и бас проседают на каждой бочке
  const padDuck = new Tone.Gain(1).connect(channels.pad)
  const bassDuck = new Tone.Gain(1).connect(channels.bass)

  // Четыре голоса — четыре патча одного и того же синтезатора
  const patchStore = getPatchStore()
  const synths = {
    pad: new EngineSynth(patchStore.pad, 8, padDuck),
    bass: new EngineSynth(patchStore.bass, 2, bassDuck),
    arp: new EngineSynth(patchStore.arp, 6, channels.arp),
    lead: new EngineSynth(patchStore.lead, 6, channels.lead)
  }

  // Барабаны: зал для «Шлейфа», перегруз для «Удара»
  const hall = new Tone.Reverb({ decay: 6, wet: 1 }).connect(channels.drums)
  const drumSend = new Tone.Gain(0).connect(hall)
  const drive = new Tone.Distortion(0.2).connect(channels.drums)
  drive.connect(drumSend)
  const kit = new Tone.Players(samples.kit, {
    baseUrl: samples.baseUrl
  }).connect(drive)

  // Удары «сердца» точки: отдельная тихая бочка, не зависит от секвенсора
  const heart = new Tone.Player({
    url: samples.baseUrl + samples.kit.kick
  }).connect(channels.bass)
  heart.volume.value = -6

  await Tone.loaded()
  await Promise.all([space.ready, hall.ready])

  audio = {
    channels,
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
  }

  updateStore({ playing, helpOpen: false })
}

function releaseSynths() {
  ;['bass', 'pad', 'arp'].forEach((id) => audio.synths[id].releaseAll())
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

  // Шлейф: 0 — сухо, как в маленькой комнате; максимум — огромный зал
  const wet = trail * trail
  ;['pad', 'arp', 'lead'].forEach((id) => ramp(audio.sends[id].gain, wet * 1.8))
  ramp(audio.sends.bass.gain, wet * 0.15)
  ramp(audio.drumSend.gain, wet * 0.7)
  ramp(audio.echo.feedback, 0.15 + trail * 0.45)

  // Удар: громкость и жёсткость барабанов
  const player = (name) => audio.kit.player(name)
  ramp(player('kick').volume, volume(punch, -26, -5))
  ramp(player('snare').volume, volume(punch, -24, -4))
  ramp(player('hat').volume, volume(punch, -30, -11))
  ramp(player('hatGhost').volume, volume(punch, -42, -23))
  ramp(player('hatOpen').volume, volume(punch, -32, -14))
  audio.drive.distortion = punch * 0.5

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

function toggleVoice(id) {
  const voice = getVoice(id)
  if (voice.alwaysOn) return
  updateVoice(id, { on: !voice.on })
  applyVoice(id)
}

function setVoiceVolume(id, value) {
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

function toggleDrumStep(row, step) {
  const pattern = structuredClone(getStore().pattern)
  pattern[row][step] = pattern[row][step] ? 0 : 1
  updateStore({ pattern })
}

function changeDrumCount(row, delta) {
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

  // Пэд: аккорд на каждый такт; с барабанами — громче
  if (step === 0 && plays(part, voice('pad'), mode)) {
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
  if (step === 0 && plays(part, voice('bass'), mode)) {
    const gap = drumsOn && chordIndex === 3
    audio.synths.bass.triggerAttackRelease(
      chord.root,
      s16Duration * (gap ? 10 : 15.5),
      time,
      0.9
    )
    draw(() => {
      env.bass = 1
      emit('flash', 'bass')
    }, time)
  }

  // Звон: «тынь-тынь» по фа-диез, между ними — ноты аккорда
  if (!plays(part, voice('arp'), mode)) return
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
  draw(() => {
    env.arp = 1
    if (step % 4 === 0) emit('flash', 'arp')
  }, time)
}

// Sidechain: громкость проваливается на бочке и за 0,2 с возвращается
function duck(gain, depth, time) {
  gain.gain.cancelScheduledValues(time)
  gain.gain.setValueAtTime(depth, time)
  gain.gain.linearRampToValueAtTime(1, time + 0.22)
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
  if (!plays(part, getVoice('drums'), mode)) return

  if (pattern.kick[step]) {
    player('kick').start(time)
    duck(audio.bassDuck, 0.3, time)
    duck(audio.padDuck, 0.15, time)
    draw(() => {
      env.kick = 1
      emit('flash', 'drums')
    }, time)
  }

  if (pattern.snare[step]) {
    player('snare').start(time)
    draw(() => {
      env.snare = 1
    }, time)
  }

  // Тихие шестнадцатые между хэтами, во «Вспышке» — дробь в конце такта
  const roll = part.voices.includes('fast') && step === 14 && bar % 2 === 1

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
  } else if (step % 2 === 1) {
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

function playNote(note) {
  emit('key', note)
  const { started, playing, recording } = getStore()
  if (!started || !audio || !getVoice('lead').on) return

  audio.synths.lead.triggerAttackRelease(shiftNote(note), '4n', Tone.now(), 0.8)
  if (recording && playing) recordNote(note)
  noteLight()
  emit('flash', 'lead')
}

// Нота — вспышка: облако раздувается, свет ярче
function noteLight() {
  env.lead = 1
  env.note = 1
  env.flash = Math.max(env.flash, 0.3)
}

function setKeyMode(keyMode) {
  updateStore({ keyMode })
}

function shiftOctave(delta) {
  updateStore({
    octave: clamp(getStore().octave + delta, OCTAVE_MIN, OCTAVE_MAX)
  })
}

// ЗАПИСЬ

function recordTicks() {
  return Tone.getTransport().PPQ * 4 * RECORD_BARS
}

function recordNote(note) {
  const transport = Tone.getTransport()
  // Выравниваю по шестнадцатым, чтобы запись попадала в ритм
  const grid = transport.PPQ / 4
  const ticks =
    (Math.round((transport.ticks % recordTicks()) / grid) * grid) %
    recordTicks()

  recordedNotes.push({ ticks, key: note, play: shiftNote(note) })
  updateStore({ recordedCount: recordedNotes.length })
}

function buildRecordedPart() {
  if (recordedPart) {
    recordedPart.dispose()
    recordedPart = null
  }
  if (!recordedNotes.length) return

  recordedPart = new Tone.Part(
    (time, note) => {
      if (!getVoice('lead').on) return
      audio.synths.lead.triggerAttackRelease(note.play, '4n', time, 0.7)
      draw(() => {
        noteLight()
        emit('key', note.key)
      }, time)
    },
    recordedNotes.map((note) => [note.ticks + 'i', note])
  )
  recordedPart.loop = true
  recordedPart.loopEnd = RECORD_BARS + 'm'
  recordedPart.start(0)
}

async function toggleRecording() {
  const recording = !getStore().recording
  if (recording && !getStore().playing) await togglePlay()
  if (!audio) return

  updateStore({ recording })
  if (!recording) buildRecordedPart()
}

function clearRecording() {
  recordedNotes = []
  buildRecordedPart()
  updateStore({ recordedCount: 0 })
}

// ПАНЕЛЬ СИНТЕЗАТОРА

function setEditing(editing) {
  updateStore({ editing })
}

function setPatchParam(key, value) {
  const { editing, patchVersion } = getStore()
  getPatchStore()[editing][key] = value
  if (audio) audio.synths[editing].apply()
  updateStore({ patchVersion: patchVersion + 1 })
}

function resetPatch() {
  const { editing, patchVersion } = getStore()
  Object.assign(getPatchStore()[editing], structuredClone(patches[editing]))
  if (audio) audio.synths[editing].apply()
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

export {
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
  toggleVoice,
  setVoiceVolume,
  setTempo,
  resetTempo,
  toggleDrumStep,
  changeDrumCount,
  shuffleArp,
  playNote,
  setKeyMode,
  shiftOctave,
  toggleRecording,
  clearRecording,
  setEditing,
  setPatchParam,
  resetPatch,
  bandLevel
}
