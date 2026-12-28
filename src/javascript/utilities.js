// Изинг: значение плавно догоняет цель
function ease(current, target, speed, dt) {
  return current + (target - current) * (1 - Math.exp(-speed * dt))
}

function clamp(value, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value))
}

// Мягкий вход и выход: 0 → 1 по S-образной кривой
function smooth(x) {
  x = clamp(x)
  return x * x * (3 - 2 * x)
}

// Быстрый старт и мягкая остановка: свет «вырывается» из точки
function burst(x) {
  x = clamp(x)
  return 1 - Math.pow(1 - x, 3)
}

// Евклид: k ударов как можно ровнее по n шагам (алгоритм Бьорклунда)
function euclid(k, n = 16) {
  return Array.from({ length: n }, (_, i) =>
    k > 0 && Math.floor((i * k) / n) !== Math.floor(((i - 1) * k) / n) ? 1 : 0
  )
}

// Громкость ручки: ноль — тишина, дальше по нарастающей
function volume(value, low, high) {
  return value < 0.02 ? -80 : low + (high - low) * Math.sqrt(value)
}

// Ручка живёт в шкале 0–1, параметр звука — в своих единицах.
// exp — для частот и времени, semi — для полутонов
// Ручка живёт в шкале 0–1, параметр звука — в своих единицах.
// exp и hz — для частот и времени (тонкая настройка внизу шкалы),
// semi — целые шаги (полутоны, биты), db — децибелы
function toNorm(value, low, high, scale) {
  if (scale === 'exp' || scale === 'hz') {
    return Math.log(value / low) / Math.log(high / low)
  }
  return (value - low) / (high - low)
}

function fromNorm(norm, low, high, scale) {
  if (scale === 'exp' || scale === 'hz') return low * Math.pow(high / low, norm)
  if (scale === 'semi') return Math.round(low + norm * (high - low))
  return low + norm * (high - low)
}

function formatParam(value, key, scale) {
  if (scale === 'semi') {
    if (key === 'bits') return value + ' бит'
    return (value > 0 ? '+' : '') + value
  }
  if (scale === 'hz') {
    if (value >= 1000) return (value / 1000).toFixed(1) + ' кГц'
    return (value < 20 ? value.toFixed(1) : Math.round(value)) + ' Гц'
  }
  if (scale === 'db') return (value > 0 ? '+' : '') + value.toFixed(1) + ' дБ'
  if (scale === 'exp') {
    return value < 1
      ? Math.round(value * 1000) + ' мс'
      : value.toFixed(1) + ' с'
  }
  return Math.round(value * 100) + '%'
}

export {
  ease,
  clamp,
  smooth,
  burst,
  euclid,
  volume,
  toNorm,
  fromNorm,
  formatParam
}
