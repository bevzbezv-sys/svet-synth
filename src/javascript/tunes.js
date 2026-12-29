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
  {
    id: 'bright',
    name: 'Свет',
    optic: 'Апертура',
    sound: 'звук глухо → ярко · вся картинка ярче',
    value: 0.6
  },
  {
    id: 'prism',
    name: 'Призма',
    optic: 'Дисперсия',
    sound: 'звук шире · цвета расходятся',
    value: 0.35
  },
  {
    id: 'punch',
    name: 'Удар',
    optic: 'Импульс',
    sound: 'удар барабанов · лучи длиннее и сильнее',
    value: 0.6
  },
  {
    id: 'trail',
    name: 'Шлейф',
    optic: 'Послесвечение',
    sound: 'зал и эхо · свет дольше тянет след',
    value: 0.4
  }
]

// Голоса: у каждого свой канал. Мелодию играешь ты, поэтому у неё нет вкл/выкл
const voices = [
  {
    id: 'pad',
    name: 'Пэд',
    optic: 'Интенсив\u00adность',
    light: 'яркость света',
    on: true,
    volume: 0.8
  },
  {
    id: 'bass',
    name: 'Бас',
    optic: 'Частота',
    light: 'скорость течения вуали',
    on: true,
    volume: 0.8
  },
  {
    id: 'arp',
    name: 'Звон',
    optic: 'Волновой фронт',
    light: 'ширина вуали',
    on: true,
    volume: 0.8
  },
  {
    id: 'drums',
    name: 'Барабаны',
    optic: 'Пульсация',
    light: 'толчки, лучи, мерцание',
    on: true,
    volume: 0.8
  },
  {
    id: 'lead',
    name: 'Мелодия',
    optic: 'Луч',
    light: 'вспышки твоих нот',
    on: true,
    volume: 0.8,
    alwaysOn: true
  }
]

// Общий круг: 16 лучей, у каждой партии своё кольцо. Один оборот —
// полтакта; бас, пэд и звон сами берут ноты из аккорда, поэтому
// фальши не бывает. Пустое кольцо — партия молчит
// prettier-ignore
const ringPattern = {
  bass:  [1,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0],
  pad:   [1,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0],
  arp:   [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0],
  kick:  [1,0,0,0, 0,0,0,0, 0,0,1,0, 0,0,0,0],
  snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
  hat:   [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0]
}

// Кольца от центра: партия, голос на пульте, внутренний и внешний радиус.
// tone — партия с нотами (бас, пэд, звон), остальные — барабаны
const rings = [
  {
    id: 'bass',
    name: 'бас',
    optic: 'Частота',
    voice: 'bass',
    from: 30,
    to: 50,
    tone: true
  },
  {
    id: 'pad',
    name: 'пэд',
    optic: 'Интенсивность',
    voice: 'pad',
    from: 56,
    to: 76,
    tone: true
  },
  {
    id: 'arp',
    name: 'звон',
    optic: 'Волновой фронт',
    voice: 'arp',
    from: 82,
    to: 102,
    tone: true
  },
  {
    id: 'kick',
    name: 'бочка',
    optic: 'Толчок',
    voice: 'drums',
    from: 110,
    to: 132
  },
  {
    id: 'snare',
    name: 'малый',
    optic: 'Дифракция',
    voice: 'drums',
    from: 138,
    to: 162
  },
  {
    id: 'hat',
    name: 'хэт',
    optic: 'Мерцание',
    voice: 'drums',
    from: 168,
    to: 194
  }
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

// ДВИЖОК СИНТЕЗАТОРА
// осциллятор A + осциллятор B + шум → микшер с перегрузом → фильтр
// (мягкий или острый, своя огибающая) → огибающая громкости.
// LFO качает высоту, фильтр или громкость — каждое назначение включается отдельно.
// Накал: пока держишь ноту, B всё сильнее раскачивает A, фильтр открывается —
// нота разгорается, и свет вместе с ней.
// Патч — все настройки одного звука, как ячейка памяти в настоящем синтезаторе
const basePatch = {
  aWave: 'sawtooth',
  aSemi: 0,
  aPw: 0.5,
  bWave: 'sawtooth',
  bSemi: 0,
  bPw: 0.5,
  bFine: 0,
  mixA: 0.8,
  mixB: 0.5,
  mixNoise: 0,
  drive: 0,
  cutoff: 1000,
  res: 0.2,
  filterMode: 'soft',
  fEnv: 0.3,
  fA: 0.01,
  fD: 0.4,
  fS: 0.4,
  fR: 0.5,
  aA: 0.01,
  aD: 0.3,
  aS: 0.8,
  aR: 0.5,
  lfoShape: 'sine',
  lfoRate: 4,
  lfoToPitch: false,
  lfoPitch: 0.15,
  lfoToFilter: false,
  lfoFilter: 0.25,
  lfoToAmp: false,
  lfoAmp: 0.3,
  heat: 0,
  heatTime: 2,
  glide: 0,
  vol: -9
}

// prettier-ignore
const patches = {
  bass: { ...basePatch, aWave: 'triangle', bWave: 'triangle', bSemi: -12, mixA: 0.9, mixB: 0.7, cutoff: 240, res: 0.1, fEnv: 0.25, fA: 0.01, fD: 0.35, fS: 0.3, fR: 0.3, aA: 0.01, aD: 0.2, aS: 1, aR: 0.25, glide: 0.02, vol: -6 },
  pad: { ...basePatch, bFine: 0.25, mixA: 0.7, mixB: 0.7, mixNoise: 0.03, cutoff: 520, res: 0.25, fEnv: 0.45, fA: 1, fD: 1.5, fS: 0.5, fR: 1.5, aA: 0.6, aD: 1, aS: 0.85, aR: 1.8, lfoRate: 0.25, lfoToFilter: true, lfoFilter: 0.25, vol: -11 },
  // Звон: Накал без разгона — B сразу раскачивает A, получается колокольчик
  arp: { ...basePatch, aWave: 'triangle', bWave: 'triangle', bSemi: 19, mixA: 1, mixB: 0, cutoff: 2600, res: 0.15, fEnv: 0.3, fA: 0.001, fD: 0.4, fS: 0, fR: 0.5, aA: 0.001, aD: 0.9, aS: 0, aR: 0.8, lfoRate: 5, heat: 0.18, heatTime: 0.005, vol: -7 },
  // Мелодия: долгая нота разгорается за пару секунд
  lead: { ...basePatch, bWave: 'square', bSemi: 12, bFine: 0.1, mixA: 0.8, mixB: 0.3, cutoff: 1100, res: 0.35, fEnv: 0.45, fA: 0.005, fD: 0.45, fS: 0.35, fR: 0.5, aA: 0.01, aD: 0.3, aS: 0.7, aR: 0.6, lfoRate: 5.5, lfoToPitch: true, lfoPitch: 0.12, heat: 0.4, heatTime: 2.5, glide: 0.06, vol: -9 },
  // Жир: два пилообразных на октаву, острый фильтр, перегруз — плотный бас-лид
  fat: { ...basePatch, bSemi: -12, bFine: 0.15, mixA: 0.9, mixB: 0.8, drive: 0.35, cutoff: 380, res: 0.45, filterMode: 'sharp', fEnv: 0.6, fA: 0.005, fD: 0.5, fS: 0.35, fR: 0.3, aA: 0.005, aD: 0.4, aS: 0.85, aR: 0.25, glide: 0.04, vol: -9 },
  // Роскошь: пила и узкий квадрат с расстройкой, мягкий фильтр медленно дышит
  lush: { ...basePatch, bWave: 'square', bPw: 0.3, bFine: 0.45, mixA: 0.7, mixB: 0.6, cutoff: 1400, res: 0.15, fEnv: 0.35, fA: 0.15, fD: 1.2, fS: 0.55, fR: 1.2, aA: 0.25, aD: 1, aS: 0.8, aR: 1.6, lfoRate: 0.4, lfoToFilter: true, lfoFilter: 0.15, heat: 0.15, heatTime: 3, vol: -12 }
}

// Звуки, которыми играют клавиши. Первые четыре — голоса группы:
// крутишь звук, и он меняется и на клавишах, и в круге
const presetNames = {
  lead: 'Мелодия',
  pad: 'Пэд',
  bass: 'Бас',
  arp: 'Звон',
  fat: 'Жир',
  lush: 'Роскошь'
}

// Панель синтезатора: ручка — [ключ патча, подпись, от, до, шкала].
// group 1 — откуда звук (осцилляторы, микшер, фильтр),
// group 2 — как он живёт во времени (огибающие, LFO, Накал)
const synthSections = [
  {
    name: 'Осциллятор A',
    group: 1,
    wave: 'aWave',
    knobs: [
      ['aSemi', 'полутоны', -24, 24, 'semi'],
      ['aPw', 'ширина', 0.05, 0.95]
    ]
  },
  {
    name: 'Осциллятор B',
    group: 1,
    wave: 'bWave',
    knobs: [
      ['bSemi', 'полутоны', -24, 24, 'semi'],
      ['bPw', 'ширина', 0.05, 0.95],
      ['bFine', 'расстр.', 0, 1]
    ]
  },
  {
    name: 'Микшер',
    group: 1,
    knobs: [
      ['mixA', 'A', 0, 1],
      ['mixB', 'B', 0, 1],
      ['mixNoise', 'шум', 0, 1],
      ['drive', 'перегруз', 0, 1]
    ]
  },
  {
    name: 'Фильтр',
    group: 1,
    choice: {
      key: 'filterMode',
      options: [
        ['soft', 'мягкий'],
        ['sharp', 'острый']
      ]
    },
    knobs: [
      ['cutoff', 'срез', 60, 8000, 'hz'],
      ['res', 'резон.', 0, 1],
      ['fEnv', 'огиб.', 0, 1]
    ]
  },
  {
    name: 'Огибающая фильтра',
    group: 1,
    knobs: [
      ['fA', 'A', 0.001, 4, 'exp'],
      ['fD', 'D', 0.01, 4, 'exp'],
      ['fS', 'S', 0, 1],
      ['fR', 'R', 0.01, 5, 'exp']
    ]
  },
  {
    name: 'Огибающая',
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
    wave: 'lfoShape',
    waves: ['sine', 'triangle', 'sawtooth', 'square', 'random'],
    knobs: [['lfoRate', 'скорость', 0.05, 12, 'hz']],
    toggles: [
      ['lfoToPitch', '→ высота', ['lfoPitch', 'высота', 0, 1]],
      ['lfoToFilter', '→ фильтр', ['lfoFilter', 'фильтр', 0, 1]],
      ['lfoToAmp', '→ громк.', ['lfoAmp', 'громк.', 0, 1]]
    ]
  },
  {
    name: 'Накал · Glide',
    group: 2,
    knobs: [
      ['heat', 'накал', 0, 1],
      ['heatTime', 'разгор', 0.005, 8, 'exp'],
      ['glide', 'glide', 0, 0.5]
    ]
  }
]

// ЭФФЕКТЫ: цепочка после синтезаторов, каждый включается отдельно.
// «Чистый звук» выключает всё разом — остаются только осцилляторы и фильтр
const effects = [
  {
    id: 'saturation',
    name: 'Сатурация',
    optic: 'Насыщенность',
    about: 'тёплые гармоники, как пульт 70-х',
    knobs: [
      ['drive', 'драйв', 0, 1],
      ['mix', 'микс', 0, 1]
    ],
    value: { on: false, drive: 0.4, mix: 0.6 }
  },
  {
    id: 'crusher',
    name: 'Восьмибитка',
    optic: 'Разрешение',
    about: 'грубое зерно, как приставка',
    knobs: [
      ['bits', 'биты', 2, 12, 'semi'],
      ['mix', 'микс', 0, 1]
    ],
    value: { on: false, bits: 5, mix: 0.5 }
  },
  {
    id: 'ring',
    name: 'Кольцевая',
    about: 'металл и «битость»',
    knobs: [
      ['frequency', 'частота', 20, 2000, 'hz'],
      ['mix', 'микс', 0, 1]
    ],
    value: { on: false, frequency: 180, mix: 0.4 }
  },
  {
    id: 'chorus',
    name: 'Хорус',
    optic: 'Двулуче\u00adпреломление',
    about: 'звук шире и гуще',
    knobs: [
      ['rate', 'скорость', 0.1, 8, 'hz'],
      ['depth', 'глубина', 0, 1],
      ['mix', 'микс', 0, 1]
    ],
    value: { on: false, rate: 1.2, depth: 0.6, mix: 0.5 }
  },
  {
    id: 'phaser',
    name: 'Фейзер',
    optic: 'Интерференция',
    about: 'плывущий «космический» сдвиг',
    knobs: [
      ['rate', 'скорость', 0.05, 6, 'hz'],
      ['depth', 'глубина', 0, 1],
      ['mix', 'микс', 0, 1]
    ],
    value: { on: false, rate: 0.4, depth: 0.6, mix: 0.5 }
  },
  {
    id: 'delay',
    name: 'Задержка',
    optic: 'Отражение',
    about: 'повторы слева и справа',
    knobs: [
      ['time', 'время', 0.05, 1, 'exp'],
      ['feedback', 'повторы', 0, 0.9],
      ['mix', 'микс', 0, 1]
    ],
    value: { on: false, time: 0.55, feedback: 0.4, mix: 0.3 }
  },
  {
    id: 'reverb',
    name: 'Реверб',
    optic: 'Рассеяние',
    about: 'зал вокруг звука',
    knobs: [
      ['decay', 'длина', 0.5, 12, 'exp'],
      ['mix', 'микс', 0, 1]
    ],
    value: { on: false, decay: 4, mix: 0.35 }
  },
  {
    id: 'eq',
    name: 'Эквалайзер',
    about: 'четыре полосы: низ, низ-середина, верх-середина, верх',
    knobs: [
      ['low', '120 Гц', -12, 12, 'db'],
      ['lowMid', '500 Гц', -12, 12, 'db'],
      ['highMid', '2,5 кГц', -12, 12, 'db'],
      ['high', '8 кГц', -12, 12, 'db']
    ],
    value: { on: false, low: 0, lowMid: 0, highMid: 0, high: 0 }
  },
  {
    id: 'compressor',
    name: 'Компрессор',
    about: 'выравнивает громкость, звук плотнее',
    knobs: [
      ['amount', 'сила', 0, 1],
      ['gain', 'усиление', 0, 12, 'db']
    ],
    value: { on: false, amount: 0.5, gain: 4 }
  }
]

// Секвенсор нот: синтезатор сам играет ноты аккорда (или зажатые клавиши)
const noteSequencerModes = [
  ['off', 'выкл'],
  ['up', '↑'],
  ['down', '↓'],
  ['updown', '↑↓'],
  ['random', 'случайно']
]

const noteSequencerRates = [
  [4, '1/4'],
  [2, '1/8'],
  [1, '1/16']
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
  ringPattern,
  rings,
  samples,
  patches,
  presetNames,
  synthSections,
  effects,
  noteSequencerModes,
  noteSequencerRates
}
