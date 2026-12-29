import { BPM, lights, voices, ringPattern, patches, effects } from './tunes.js'

// Состояние инструмента: что видно в интерфейсе. Меняется только через
// updateStore, после чего интерфейс перерисовывается
let store = {
  started: false,
  loading: false,
  loadError: false,
  playing: false,
  // free — свободная игра, demo — готовая композиция со сценами
  mode: 'free',
  helpOpen: false,
  panelOpen: true,
  tab: 'play',
  lights: Object.fromEntries(lights.map((light) => [light.id, light.value])),
  breathing: Object.fromEntries(lights.map((light) => [light.id, false])),
  voices: voices.map((voice) => ({ ...voice })),
  bpm: BPM,
  pattern: structuredClone(ringPattern),
  step: -1,
  variation: 0,
  keyMode: 'penta',
  octave: 0,
  recording: false,
  // Запись дорожками: какая пишется, сводка дорожек, писать ли поверх круга
  recordingTrack: null,
  tracks: [],
  recordCircle: false,
  recordNote: '',
  // Играет ли круг: запись без круга включает только дорожки
  circle: true,
  sequencerMode: 'off',
  sequencerRate: 2,
  editing: 'lead',
  // Свои звуки: накрутила ручками — сохранила. { id, name, base }
  customSounds: [],
  patchVersion: 0,
  effects: Object.fromEntries(
    effects.map((effect) => [effect.id, { ...effect.value }])
  ),
  clean: false,
  // Что делает касание света: play — нота, compose — нота на круге
  lightMode: 'play',
  // яркость самой картинки света (не звука): 1, 0.55 или 0.25
  glow: 1,
  // Пояснения к названиям: «Частота (бас)» или просто «Частота»
  terms: true
}

// Патчи синтезаторов меняются на месте: на них ссылаются голоса синтезатора
const patchStore = structuredClone(patches)

// События для визуала: затухают сами в каждом кадре (automation.js)
const env = {
  kick: 0,
  snare: 0,
  bass: 0,
  // Тянущаяся нота баса: сила и до какого момента она звучит
  bassHold: 0,
  bassUntil: 0,
  arp: 0,
  pad: 0,
  lead: 0,
  high: 0,
  flash: 0,
  heart: 0,
  note: 0,
  // Накал зажатой ноты: копится, пока держишь клавишу
  heat: 0,
  // Разгон: чем чаще и дольше играешь, тем крупнее волны — до «Вспышки»
  burst: 0
}

const listeners = new Set()
const signals = {}

function getStore() {
  return store
}

function getStoreItem(key) {
  return store[key]
}

function updateStore(changes) {
  store = { ...store, ...changes }
  listeners.forEach((listener) => listener(store))
}

function updateStoreItem(key, value) {
  updateStore({ [key]: value })
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function getVoice(id) {
  return store.voices.find((voice) => voice.id === id)
}

function updateVoice(id, changes) {
  updateStore({
    voices: store.voices.map((voice) =>
      voice.id === id ? { ...voice, ...changes } : voice
    )
  })
}

function getPatchStore() {
  return patchStore
}

// Короткие сигналы для интерфейса: вспыхнуть точке голоса, клавише
function emit(type, payload) {
  ;(signals[type] || []).forEach((listener) => listener(payload))
}

function on(type, listener) {
  signals[type] = signals[type] || []
  signals[type].push(listener)
  return () => {
    signals[type] = signals[type].filter((l) => l !== listener)
  }
}

export {
  getStore,
  getStoreItem,
  updateStore,
  updateStoreItem,
  subscribe,
  getVoice,
  updateVoice,
  getPatchStore,
  env,
  emit,
  on
}
