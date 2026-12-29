import { lights } from './tunes.js'
import { getStore, updateStore, env } from './store.js'
import { applyLights } from './controller.js'
import { clamp } from './utilities.js'

// «Дыхание» ручек света: кнопка ~ под ручкой включает LFO —
// ручка сама плавает на ±0,3 вокруг выставленного значения.
// У каждой ручки свой темп, поэтому вместе они не повторяются

const AMOUNT = 0.3
const phases = {}
const bases = {}
let sinceUpdate = 0

function periodOf(index) {
  return 5 + index * 1.3
}

function updateBreathing(dt) {
  const { playing, breathing, lights: values } = getStore()

  lights.forEach(({ id }) => {
    // Пока ручка не дышит, запоминаем, где её оставила рука
    if (!breathing[id] && phases[id] !== undefined) {
      delete phases[id]
      updateStore({ lights: { ...getStore().lights, [id]: bases[id] } })
      applyLights()
    }
    if (!breathing[id]) bases[id] = values[id]
  })

  if (!playing) return

  const breathingIds = lights.filter(({ id }) => breathing[id])
  if (!breathingIds.length) return

  // Звук и интерфейс обновляем 16 раз в секунду — этого хватает глазу и уху
  sinceUpdate += dt
  if (sinceUpdate < 0.06) return

  const next = { ...getStore().lights }
  breathingIds.forEach(({ id }) => {
    const index = lights.findIndex((light) => light.id === id)
    phases[id] =
      (phases[id] || 0) + (sinceUpdate * Math.PI * 2) / periodOf(index)
    next[id] = clamp(bases[id] + AMOUNT * Math.sin(phases[id]))
  })
  sinceUpdate = 0

  updateStore({ lights: next })
  applyLights()
}

// Когда рука двигает дышащую ручку, новое значение становится центром дыхания
function setBreathingBase(id, value) {
  bases[id] = value
}

// События звука для визуала гаснут сами, у каждого своя скорость
const decay = {
  flash: 6,
  kick: 5,
  snare: 4,
  bass: 3,
  arp: 5,
  pad: 1.2,
  lead: 3,
  high: 8,
  heart: 2.2,
  note: 2.4,
  // Разгон от твоей игры: каждая нота добавляет, гаснет медленно
  burst: 0.45
}

// Импульс — резкость: чем выше, тем короче и острее вспышки от барабанов
const sharpened = ['kick', 'snare', 'flash']

function decayEnvelopes(dt) {
  const sharp = 0.4 + getStore().lights.punch
  Object.keys(decay).forEach((key) => {
    const rate = (decay[key] || 5) * (sharpened.includes(key) ? sharp : 1)
    env[key] *= Math.exp(-dt * rate)
  })
}

export { updateBreathing, setBreathingBase, decayEnvelopes }
