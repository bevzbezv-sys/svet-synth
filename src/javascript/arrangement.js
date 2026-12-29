// Форма трека для режима «Демо»: жизнь света от точки до вспышки и обратно.
// grow — размер облака, wave — крупность волн, peak — кульминация,
// level — высота кривой на шкале сцен. В voices — кто вступает в этой сцене:
// pad — пэд, sub — бас, bells4/8/16 — звон четвертями, восьмыми, шестнадцатыми,
// drums — барабаны, fast — дробь хэта во «Вспышке».
// lights — куда Демо само ведёт ручки света в этой сцене (их видно на пульте)

// prettier-ignore
const parts = [
  { name: 'Точка',    from: 0,  to: 4,  level: 0.12, grow: 0.8,  wave: 0, voices: ['pad', 'bells4'], lights: { bright: 0.35, prism: 0.25, punch: 0.4, trail: 0.65 } },
  { name: 'Рост',     from: 4,  to: 12, level: 0.5,  grow: 0.85, wave: 0, voices: ['pad', 'bells8', 'sub'], lights: { bright: 0.5, prism: 0.3, punch: 0.5, trail: 0.5 } },
  { name: 'Свет',     from: 12, to: 28, level: 0.8,  grow: 0.9,  wave: 0, voices: ['pad', 'bells8', 'sub', 'drums'], lights: { bright: 0.6, prism: 0.35, punch: 0.6, trail: 0.4 } },
  { name: 'Вспышка',  from: 28, to: 36, level: 1,    grow: 1.05, wave: 1, peak: 1, voices: ['pad', 'bells16', 'sub', 'drums', 'fast'], lights: { bright: 0.85, prism: 0.55, punch: 0.8, trail: 0.35 } },
  { name: 'Угасание', from: 36, to: 44, level: 0.15, grow: 0.9,  wave: 0, voices: ['pad', 'bells4'], lights: { bright: 0.3, prism: 0.3, punch: 0.4, trail: 0.75 } }
]

const DEMO_BARS = 44

// Свободная игра: круг из четырёх аккордов, голоса включаешь сама
const free = {
  name: 'Свободно',
  from: 0,
  to: 4,
  level: 0.8,
  grow: 0.9,
  wave: 0,
  voices: ['pad', 'bells8', 'sub', 'drums']
}

// Удары «сердца» точки в Демо: три в начале (на третьем точка выпускает
// волны) и два в угасании
const heartbeats = [
  { bar: 1, step: 0, strong: false },
  { bar: 2, step: 0, strong: false },
  { bar: 3, step: 0, strong: true },
  { bar: 41, step: 0, strong: true },
  { bar: 41, step: 8, strong: false },
  { bar: 42, step: 0, strong: false }
]

const sceneTokens = { pad: 'pad', bass: 'sub', drums: 'drums' }

function loopBars(mode) {
  return mode === 'demo' ? DEMO_BARS : free.to
}

function partAt(bar, mode) {
  if (mode !== 'demo') return free
  return parts.find((part) => bar >= part.from && bar < part.to) || parts[0]
}

// Звучит ли голос: выключенный молчит всегда; в свободной игре включённый
// играет всегда; в Демо — когда его зовёт сцена
function plays(part, voice, mode) {
  if (!voice.on) return false
  if (mode !== 'demo' || voice.id === 'lead') return true
  if (voice.id === 'arp') return part.voices.some((v) => v.startsWith('bells'))
  return part.voices.includes(sceneTokens[voice.id])
}

// Как часто бьёт звон: каждый шаг, через шаг или через четыре
function arpEvery(part) {
  if (part.voices.includes('bells16')) return 1
  if (part.voices.includes('bells4')) return 4
  return 2
}

function heartbeatAt(bar, step) {
  return heartbeats.find((beat) => beat.bar === bar && beat.step === step)
}

export {
  parts,
  DEMO_BARS,
  free,
  loopBars,
  partAt,
  plays,
  arpEvery,
  heartbeatAt
}
