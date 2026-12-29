import * as Tone from 'tone'

// Цепочка эффектов после синтезаторов:
// сатурация → восьмибитка → кольцевая → хорус → фейзер → задержка → реверб
// → эквалайзер → компрессор. Выключенный эффект пропускает звук как есть

// Сатурация «как пульт 70-х»: мягкое насыщение, чётные и нечётные гармоники
function saturationCurve(drive) {
  const k = 1 + drive * 12
  return (x) => Math.tanh(k * x + 0.15 * drive * x * x) / Math.tanh(k)
}

// Кольцевая модуляция: звук умножается на синус, получается металл
class RingModulator {
  constructor() {
    this.input = new Tone.Gain(1)
    this.output = new Tone.Gain(1)
    this.dry = new Tone.Gain(1).connect(this.output)
    this.wet = new Tone.Gain(0).connect(this.output)
    this.multiply = new Tone.Gain(0).connect(this.wet)
    this.carrier = new Tone.Oscillator(180, 'sine').connect(this.multiply.gain)
    this.carrier.start()
    this.input.connect(this.dry)
    this.input.connect(this.multiply)
  }

  set({ on, frequency, mix }) {
    const amount = on ? mix : 0
    this.carrier.frequency.rampTo(frequency, 0.05)
    this.dry.gain.rampTo(1 - amount, 0.05)
    this.wet.gain.rampTo(amount * 1.4, 0.05)
  }
}

class EffectsChain {
  constructor() {
    this.input = new Tone.Gain(1)
    this.output = new Tone.Gain(1)

    this.saturation = new Tone.WaveShaper(saturationCurve(0.4), 2048)
    this.saturation.oversample = '2x'
    this.saturationDry = new Tone.Gain(1)
    this.saturationWet = new Tone.Gain(0)
    this.saturationOut = new Tone.Gain(1)
    this.crusher = new Tone.BitCrusher(5)
    this.ring = new RingModulator()
    this.chorus = new Tone.Chorus({
      frequency: 1.2,
      delayTime: 3.5,
      depth: 0.6
    }).start()
    this.phaser = new Tone.Phaser({
      frequency: 0.4,
      octaves: 3,
      baseFrequency: 400
    })
    this.delay = new Tone.PingPongDelay(0.55, 0.4)
    this.reverb = new Tone.Reverb({ decay: 4, preDelay: 0.02 })
    this.eq = [
      new Tone.Filter({ type: 'lowshelf', frequency: 120 }),
      new Tone.Filter({ type: 'peaking', frequency: 500, Q: 0.9 }),
      new Tone.Filter({ type: 'peaking', frequency: 2500, Q: 0.9 }),
      new Tone.Filter({ type: 'highshelf', frequency: 8000 })
    ]
    this.compressor = new Tone.Compressor({
      threshold: 0,
      ratio: 1,
      attack: 0.01,
      release: 0.2
    })
    this.makeup = new Tone.Gain(1)

    // Сатурация с миксом: сухой и насыщенный сигнал смешиваются
    this.saturationIn = new Tone.Gain(1)
    this.saturationIn.connect(this.saturationDry)
    this.saturationIn.connect(this.saturation)
    this.saturation.connect(this.saturationWet)
    this.saturationDry.connect(this.saturationOut)
    this.saturationWet.connect(this.saturationOut)

    // Звено цепочки: вход и выход. Выключенные эффекты не стоят в цепочке
    // и не считаются — так компьютеру легче, звук не лагает
    Tone.connectSeries(...this.eq)
    this.compressor.connect(this.makeup)
    this.stages = [
      ['saturation', this.saturationIn, this.saturationOut],
      ['crusher', this.crusher, this.crusher],
      ['ring', this.ring.input, this.ring.output],
      ['chorus', this.chorus, this.chorus],
      ['phaser', this.phaser, this.phaser],
      ['delay', this.delay, this.delay],
      ['reverb', this.reverb, this.reverb],
      ['eq', this.eq[0], this.eq[3]],
      ['compressor', this.compressor, this.makeup]
    ]
    this.route = null
    this.reroute(() => false)

    this.lastDecay = 4
  }

  ready() {
    return this.reverb.ready
  }

  reroute(on) {
    const active = this.stages.filter(([id]) => on(id))
    const route = active.map(([id]) => id).join(',')
    if (route === this.route) return
    this.route = route

    this.input.disconnect()
    this.stages.forEach(([, , out]) => out.disconnect())
    let previous = this.input
    active.forEach(([, input, out]) => {
      previous.connect(input)
      previous = out
    })
    previous.connect(this.output)
  }

  // state — настройки эффектов из store; clean — «Чистый звук»
  apply(state, clean) {
    const on = (id) => !clean && state[id].on
    const ramp = (param, value) => param.rampTo(value, 0.05)
    this.reroute(on)

    const saturation = state.saturation
    this.saturation.curve = new Float32Array(
      Array.from({ length: 2048 }, (_, i) =>
        saturationCurve(saturation.drive)((i / 2047) * 2 - 1)
      )
    )
    // Насыщенный сигнал громче сухого: подтягиваем, чтобы драйв менял
    // характер, а не только громкость
    const saturationMix = on('saturation') ? saturation.mix : 0
    ramp(this.saturationDry.gain, 1 - saturationMix)
    ramp(this.saturationWet.gain, saturationMix / (1 + saturation.drive * 4))

    this.crusher.bits.value = state.crusher.bits
    this.crusher.wet.value = on('crusher') ? state.crusher.mix : 0

    this.ring.set({ ...state.ring, on: on('ring') })

    this.chorus.frequency.value = state.chorus.rate
    this.chorus.depth = state.chorus.depth
    this.chorus.wet.value = on('chorus') ? state.chorus.mix : 0

    this.phaser.frequency.value = state.phaser.rate
    this.phaser.octaves = 1 + state.phaser.depth * 5
    this.phaser.wet.value = on('phaser') ? state.phaser.mix : 0

    ramp(this.delay.delayTime, state.delay.time)
    ramp(this.delay.feedback, state.delay.feedback)
    this.delay.wet.value = on('delay') ? state.delay.mix : 0

    // Длина зала пересчитывается не на каждое движение ручки, а когда она замерла
    if (Math.abs(state.reverb.decay - this.lastDecay) > 0.05) {
      this.lastDecay = state.reverb.decay
      clearTimeout(this.decayTimer)
      this.decayTimer = setTimeout(() => {
        this.reverb.decay = this.lastDecay
      }, 250)
    }
    this.reverb.wet.value = on('reverb') ? state.reverb.mix : 0

    const eq = state.eq
    ;[eq.low, eq.lowMid, eq.highMid, eq.high].forEach((gain, i) => {
      ramp(this.eq[i].gain, on('eq') ? gain : 0)
    })

    // Компрессор: сила опускает порог и поднимает соотношение
    const compressor = state.compressor
    const squeeze = on('compressor') ? compressor.amount : 0
    this.compressor.threshold.value = -40 * squeeze
    this.compressor.ratio.value = 1 + 7 * squeeze
    ramp(
      this.makeup.gain,
      Tone.dbToGain(on('compressor') ? compressor.gain : 0)
    )
  }
}

export { EffectsChain }
