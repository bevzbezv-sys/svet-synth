// Данные трека и звуков: аккорды, ноты, патчи синтезатора, ритм.
// Всё, что звучит, описано здесь; как оно играет — в controller.js

// Темп: барабаны идут вдвое быстрее — 164, как в драм-н-бейсе
const BPM = 82
const TEMPO_MIN = 70
const TEMPO_MAX = 100

// Соль-диез минор: G#m – B – D#m – F#, аккорд на каждый такт
const chords = [
  { notes: ['G#3', 'B3', 'D#4'], root: 'G#1' },
  { notes: ['F#3', 'B3', 'D#4'], root: 'B1' },
  { notes: ['F#3', 'A#3', 'D#4'], root: 'D#1' },
  { notes: ['F#3', 'A#3', 'C#4'], root: 'F#1' }
]

// Пентатоника соль-диез минор: любые ноты звучат вместе
const pentatonic = [
  { note: 'G#4', code: 'KeyA', letter: 'A' },
  { note: 'B4', code: 'KeyS', letter: 'S' },
  { note: 'C#5', code: 'KeyD', letter: 'D' },
  { note: 'D#5', code: 'KeyF', letter: 'F' },
  { note: 'F#5', code: 'KeyG', letter: 'G' },
  { note: 'G#5', code: 'KeyH', letter: 'H' },
  { note: 'B5', code: 'KeyJ', letter: 'J' }
]

// «Все ноты»: две октавы, как на пианино. Клавиши компьютера — по физическому
// месту, поэтому работает и в русской раскладке
// prettier-ignore
const piano = [
  ['C4', 'KeyZ', 'Z'], ['C#4', 'KeyS', 'S'], ['D4', 'KeyX', 'X'], ['D#4', 'KeyD', 'D'],
  ['E4', 'KeyC', 'C'], ['F4', 'KeyV', 'V'], ['F#4', 'KeyG', 'G'], ['G4', 'KeyB', 'B'],
  ['G#4', 'KeyH', 'H'], ['A4', 'KeyN', 'N'], ['A#4', 'KeyJ', 'J'], ['B4', 'KeyM', 'M'],
  ['C5', 'KeyQ', 'Q'], ['C#5', 'Digit2', '2'], ['D5', 'KeyW', 'W'], ['D#5', 'Digit3', '3'],
  ['E5', 'KeyE', 'E'], ['F5', 'KeyR', 'R'], ['F#5', 'Digit5', '5'], ['G5', 'KeyT', 'T'],
  ['G#5', 'Digit6', '6'], ['A5', 'KeyY', 'Y'], ['A#5', 'Digit7', '7'], ['B5', 'KeyU', 'U']
].map(([note, code, letter]) => ({ note, code, letter }))

const OCTAVE_MIN = -3
const OCTAVE_MAX = 2

// Запись мелодии повторяется по кругу из четырёх тактов — четырёх аккордов
const RECORD_BARS = 4

// Четыре свойства света: каждое двигает и картинку, и звук
const lights = [
  { id: 'bright', name: 'Свет', sound: 'фильтр: глухо → ярко', value: 0.6 },
  {
    id: 'prism',
    name: 'Призма',
    sound: 'звук шире, цвета расходятся',
    value: 0.35
  },
  { id: 'punch', name: 'Удар', sound: 'барабаны', value: 0.6 },
  { id: 'trail', name: 'Шлейф', sound: 'зал и эхо', value: 0.4 }
]

// Голоса: у каждого свой канал. Мелодию играешь ты, поэтому у неё нет вкл/выкл
const voices = [
  { id: 'pad', name: 'Пэд', on: true, volume: 0.8 },
  { id: 'bass', name: 'Бас', on: false, volume: 0.8 },
  { id: 'arp', name: 'Звон', on: false, volume: 0.8 },
  { id: 'drums', name: 'Барабаны', on: false, volume: 0.8 },
  { id: 'lead', name: 'Мелодия', on: true, volume: 0.8, alwaysOn: true }
]

// Секвенсор барабанов: 3 ряда по 16 шагов — один быстрый такт драм-н-бейса
// prettier-ignore
const drumPattern = {
  kick:  [1,0,0,0, 0,0,0,0, 0,0,1,0, 0,0,0,0],
  snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
  hat:   [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0]
}

// Кольца лучей: ряд, внутренний и внешний радиус
const drumRows = [
  { id: 'kick', name: 'бочка', from: 50, to: 92 },
  { id: 'snare', name: 'малый', from: 102, to: 144 },
  { id: 'hat', name: 'хэт', from: 154, to: 194 }
]

const samples = {
  baseUrl: 'samples/drums/',
  kit: {
    kick: 'kick_v2.wav',
    snare: 'snare_v2.wav',
    hat: 'hat_v2.wav',
    hatGhost: 'hat_v2.wav',
    hatOpen: 'ohat.wav'
  }
}

// ДВИЖОК ПО МОТИВАМ PROPHET-5
// осциллятор A + осциллятор B + шум → микшер → фильтр с резонансом (своя ADSR)
// → усилитель (своя ADSR). LFO качает высоту или фильтр, Poly-Mod даёт
// «колокольные» звуки, Glide — скольжение.
// Патч — все настройки одного звука, как ячейка памяти в настоящем синтезаторе
// prettier-ignore
const patches = {
  bass: { aWave: 'triangle', aPw: 0.5, bWave: 'triangle', bSemi: -12, bFine: 0, mixA: 0.9, mixB: 0.7, mixNoise: 0, cutoff: 240, res: 0.1, fEnv: 0.25, fA: 0.01, fD: 0.35, fS: 0.3, fR: 0.3, aA: 0.01, aD: 0.2, aS: 1, aR: 0.25, lfoRate: 4, lfoFreq: 0, lfoFilter: 0, pmB: 0, pmEnv: 0, glide: 0.02, vol: -6 },
  pad: { aWave: 'sawtooth', aPw: 0.5, bWave: 'sawtooth', bSemi: 0, bFine: 0.25, mixA: 0.7, mixB: 0.7, mixNoise: 0.03, cutoff: 520, res: 0.25, fEnv: 0.45, fA: 1, fD: 1.5, fS: 0.5, fR: 1.5, aA: 0.6, aD: 1, aS: 0.85, aR: 1.8, lfoRate: 0.25, lfoFreq: 0, lfoFilter: 0.25, pmB: 0, pmEnv: 0, glide: 0, vol: -11 },
  arp: { aWave: 'triangle', aPw: 0.5, bWave: 'triangle', bSemi: 19, bFine: 0, mixA: 1, mixB: 0, mixNoise: 0, cutoff: 2600, res: 0.15, fEnv: 0.3, fA: 0.001, fD: 0.4, fS: 0, fR: 0.5, aA: 0.001, aD: 0.9, aS: 0, aR: 0.8, lfoRate: 5, lfoFreq: 0, lfoFilter: 0, pmB: 0.35, pmEnv: 0, glide: 0, vol: -7 },
  lead: { aWave: 'sawtooth', aPw: 0.5, bWave: 'square', bSemi: 12, bFine: 0.1, mixA: 0.8, mixB: 0.3, mixNoise: 0, cutoff: 1100, res: 0.35, fEnv: 0.45, fA: 0.005, fD: 0.45, fS: 0.35, fR: 0.5, aA: 0.01, aD: 0.3, aS: 0.7, aR: 0.6, lfoRate: 5.5, lfoFreq: 0.12, lfoFilter: 0, pmB: 0, pmEnv: 0, glide: 0.06, vol: -9 }
}

const presetNames = { lead: 'Мелодия', pad: 'Пэд', bass: 'Бас', arp: 'Звон' }

// Панель синтезатора: параметр — ключ патча, подпись, диапазон и шкала.
// group 1 — откуда звук (осцилляторы, микшер, фильтр), group 2 — как он живёт
// во времени (громкость, LFO, Poly-Mod, Glide). На узком экране группы
// стоят двумя ровными рядами, на широком — в одну линию
const synthSections = [
  {
    name: 'Осциллятор A',
    group: 1,
    wave: 'aWave',
    knobs: [['aPw', 'ширина', 0.05, 0.95]]
  },
  {
    name: 'Осциллятор B',
    group: 1,
    wave: 'bWave',
    knobs: [
      ['bSemi', 'частота', -24, 24, 'semi'],
      ['bFine', 'расстр.', 0, 1]
    ]
  },
  {
    name: 'Микшер',
    group: 1,
    knobs: [
      ['mixA', 'A', 0, 1],
      ['mixB', 'B', 0, 1],
      ['mixNoise', 'шум', 0, 1]
    ]
  },
  {
    name: 'Фильтр',
    group: 1,
    knobs: [
      ['cutoff', 'срез', 60, 8000, 'exp'],
      ['res', 'резон.', 0, 1],
      ['fEnv', 'огиб.', 0, 1],
      ['fA', 'A', 0.001, 4, 'exp'],
      ['fD', 'D', 0.01, 4, 'exp'],
      ['fS', 'S', 0, 1],
      ['fR', 'R', 0.01, 5, 'exp']
    ]
  },
  {
    name: 'Громкость',
    group: 2,
    knobs: [
      ['aA', 'A', 0.001, 4, 'exp'],
      ['aD', 'D', 0.01, 4, 'exp'],
      ['aS', 'S', 0, 1],
      ['aR', 'R', 0.01, 5, 'exp']
    ]
  },
  {
    name: 'LFO',
    group: 2,
    knobs: [
      ['lfoRate', 'скорость', 0.05, 12, 'exp'],
      ['lfoFreq', '→ высота', 0, 1],
      ['lfoFilter', '→ фильтр', 0, 1]
    ]
  },
  // Poly-Mod и Glide стоят рядом, в левой части панели
  {
    name: 'Poly-Mod · Glide',
    group: 2,
    knobs: [
      ['pmB', 'B → A', 0, 1],
      ['pmEnv', 'огиб. → A', 0, 1],
      ['glide', 'glide', 0, 0.5]
    ]
  }
]

export {
  BPM,
  TEMPO_MIN,
  TEMPO_MAX,
  chords,
  pentatonic,
  piano,
  OCTAVE_MIN,
  OCTAVE_MAX,
  RECORD_BARS,
  lights,
  voices,
  drumPattern,
  drumRows,
  samples,
  patches,
  presetNames,
  synthSections
}
