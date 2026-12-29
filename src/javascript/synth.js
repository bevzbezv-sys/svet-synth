import * as Tone from 'tone'

// Синтезатор «Свет»: классическая субтрактивная схема.
// Голос — одна нота, синтезатор — несколько голосов с общим шумом,
// общим LFO и одним патчем

function waveType(wave, pulseWidth) {
  if (wave === 'square') {
    return { type: 'pulse', width: (pulseWidth - 0.5) * 1.8 }
  }
  return { type: wave }
}

// Мягкое насыщение: чем сильнее сигнал, тем больше гармоник
const softClip = (x) => Math.tanh(x)

// Голос: два осциллятора и шум → микшер с перегрузом → фильтр → огибающая
class SynthVoice {
  constructor(synth) {
    this.synth = synth

    // Тремоло от LFO стоит после огибающей
    this.tremolo = new Tone.Gain(1).connect(synth.out)
    // Накал нарастает и в громкости: держишь ноту — она крепнет
    this.swell = new Tone.Gain(1).connect(this.tremolo)
    this.amp = new Tone.AmplitudeEnvelope().connect(this.swell)
    this.filter = new Tone.Filter({ type: 'lowpass', rolloff: -12 }).connect(
      this.amp
    )

    // Перегруз микшера: громче на входе — больше грязи и зерна
    this.makeup = new Tone.Gain(1).connect(this.filter)
    this.shaper = new Tone.WaveShaper(softClip, 1024).connect(this.makeup)
    this.driveIn = new Tone.Gain(1).connect(this.shaper)

    this.mixA = new Tone.Gain().connect(this.driveIn)
    this.mixB = new Tone.Gain().connect(this.driveIn)
    this.mixNoise = new Tone.Gain().connect(this.driveIn)
    synth.noise.connect(this.mixNoise)

    this.oscA = new Tone.OmniOscillator({ type: 'sawtooth' })
      .connect(this.mixA)
      .start()
    this.oscB = new Tone.OmniOscillator({ type: 'sawtooth' })
      .connect(this.mixB)
      .start()

    // Огибающая фильтра (0…1) → в герцы среза
    this.filterEnvelope = new Tone.Envelope()
    this.filterEnvelopeAmount = new Tone.Gain(0).connect(this.filter.frequency)
    this.filterEnvelope.connect(this.filterEnvelopeAmount)

    // Накал: осциллятор B раскачивает частоту A, сила растёт, пока держишь ноту
    this.heat = new Tone.Gain(0).connect(this.oscA.frequency)
    this.oscB.connect(this.heat)

    // Общий LFO синтезатора: каждое назначение включается отдельно
    synth.lfoPitch.connect(this.oscA.detune)
    synth.lfoPitch.connect(this.oscB.detune)
    synth.lfoFilter.connect(this.filter.frequency)
    synth.lfoAmp.connect(this.tremolo.gain)

    this.busyUntil = 0
    this.held = false
    this.lastFrequency = 0
    this.cutoff = 1000
  }

  apply(patch) {
    // Форму волны и крутизну фильтра меняем, только если они правда
    // поменялись: Tone пересоздаёт для этого звуковые узлы, а это
    // дорого и даёт щелчки и лаги, если делать так десять раз в секунду
    this.changed('oscA', waveType(patch.aWave, patch.aPw), (v) =>
      this.oscA.set(v)
    )
    this.changed('oscB', waveType(patch.bWave, patch.bPw), (v) =>
      this.oscB.set(v)
    )
    this.mixA.gain.value = patch.mixA * 0.5
    this.mixB.gain.value = patch.mixB * 0.5
    this.mixNoise.gain.value = patch.mixNoise * 0.5
    this.driveIn.gain.value = 1 + patch.drive * 10
    this.makeup.gain.value = 1 / (1 + patch.drive * 2.5)

    // Мягкий фильтр — плавный и музыкальный, острый — резкий, «прорезает»
    const sharp = patch.filterMode === 'sharp'
    this.changed('rolloff', sharp ? -24 : -12, (v) => {
      this.filter.rolloff = v
    })
    this.filter.Q.value = 0.5 + patch.res * (sharp ? 20 : 9)

    this.changed(
      'filterEnvelope',
      [patch.fA, patch.fD, patch.fS, patch.fR],
      () =>
        this.filterEnvelope.set({
          attack: patch.fA,
          decay: patch.fD,
          sustain: patch.fS,
          release: patch.fR
        })
    )
    this.changed('amp', [patch.aA, patch.aD, patch.aS, patch.aR], () =>
      this.amp.set({
        attack: patch.aA,
        decay: patch.aD,
        sustain: patch.aS,
        release: patch.aR
      })
    )
    // Призма разводит осцилляторы A и B
    this.oscB.detune.value = patch.bFine * 40 + this.synth.prism * 25
  }

  changed(key, value, set) {
    if (!this.last) this.last = {}
    const text = JSON.stringify(value)
    if (this.last[key] === text) return
    this.last[key] = text
    set(value)
  }

  // Нота началась: осцилляторы на нужную высоту, огибающие пошли
  start(frequency, time, velocity) {
    const patch = this.synth.patch
    const ratioA = Math.pow(2, patch.aSemi / 12)
    const ratioB = Math.pow(2, patch.bSemi / 12)
    const targets = [
      [this.oscA, frequency * ratioA, this.lastFrequency * ratioA],
      [this.oscB, frequency * ratioB, this.lastFrequency * ratioB]
    ]

    targets.forEach(([osc, target, from]) => {
      osc.frequency.cancelScheduledValues(time)

      // Glide: нота скользит от предыдущей
      if (patch.glide > 0.005 && from) {
        osc.frequency.setValueAtTime(from, time)
        osc.frequency.exponentialRampToValueAtTime(target, time + patch.glide)
      } else {
        osc.frequency.setValueAtTime(target, time)
      }
    })
    this.lastFrequency = frequency

    // Свет открывает фильтр: срез умножается на яркость
    this.cutoff = Math.min(14000, patch.cutoff * this.synth.light)
    this.filterEnvelopeAmount.gain.setValueAtTime(
      this.cutoff * (Math.pow(2, patch.fEnv * 5) - 1),
      time
    )

    // Накал: за время «разгор» нота разгорается — B раскачивает A,
    // фильтр открывается шире
    const heatEnd = time + Math.max(0.005, patch.heatTime)
    const heatAmount = frequency * ratioA * patch.heat * 4
    this.heat.gain.cancelScheduledValues(time)
    this.heat.gain.setValueAtTime(0, time)
    this.heat.gain.linearRampToValueAtTime(heatAmount, heatEnd)
    this.filter.frequency.cancelScheduledValues(time)
    this.filter.frequency.setValueAtTime(this.cutoff, time)
    this.filter.frequency.linearRampToValueAtTime(
      Math.min(16000, this.cutoff * (1 + patch.heat * 6)),
      heatEnd
    )

    this.swell.gain.cancelScheduledValues(time)
    // начинается тише, к концу разгора — громче: звук и свет растут вместе
    this.swell.gain.setValueAtTime(1 - patch.heat * 0.9, time)
    this.swell.gain.exponentialRampToValueAtTime(1 + patch.heat * 1.4, heatEnd)

    this.filterEnvelope.triggerAttack(time)
    this.amp.triggerAttack(time, velocity)
    this.held = true
    this.busyUntil = Infinity
  }

  // Нота отпущена: огибающие гаснут, накал остывает
  stop(time) {
    const release = this.synth.patch.aR
    this.filterEnvelope.triggerRelease(time)
    this.amp.triggerRelease(time)
    this.swell.gain.cancelAndHoldAtTime(time)
    this.heat.gain.cancelAndHoldAtTime(time)
    this.heat.gain.linearRampToValueAtTime(0, time + release)
    this.filter.frequency.cancelAndHoldAtTime(time)
    this.filter.frequency.linearRampToValueAtTime(this.cutoff, time + release)
    this.held = false
    this.busyUntil = time + release
  }
  // Убрать голос совсем: все узлы Tone, из которых он собран
  dispose() {
    Object.values(this).forEach((node) => {
      if (node && node !== this.synth && typeof node.dispose === 'function') {
        node.dispose()
      }
    })
  }
}

// Полифонический синтезатор: несколько голосов, общий шум, общий LFO, свой патч
class PolySynth {
  constructor(patch, polyphony, destination) {
    this.patch = patch
    this.light = 1
    this.prism = 0
    this.out = new Tone.Volume(patch.vol).connect(destination)
    this.noise = new Tone.Noise('white').start()

    // LFO: обычная волна или случайная (новое значение на каждый удар LFO)
    this.lfo = new Tone.LFO({
      frequency: patch.lfoRate,
      min: -1,
      max: 1
    }).start()
    this.random = new Tone.Signal(0)
    this.randomClock = new Tone.Clock((time) => {
      this.random.setValueAtTime(Math.random() * 2 - 1, time)
    }, patch.lfoRate).start()
    this.lfoWave = new Tone.Gain(1)
    this.lfoRandom = new Tone.Gain(0)
    this.lfo.connect(this.lfoWave)
    this.random.connect(this.lfoRandom)

    this.lfoPitch = new Tone.Gain(0)
    this.lfoFilter = new Tone.Gain(0)
    this.lfoAmp = new Tone.Gain(0)
    ;[this.lfoWave, this.lfoRandom].forEach((source) => {
      source.connect(this.lfoPitch)
      source.connect(this.lfoFilter)
      source.connect(this.lfoAmp)
    })

    this.voices = Array.from({ length: polyphony }, () => new SynthVoice(this))
    this.heldNotes = new Map()
    this.apply()
  }

  setPatch(patch) {
    this.releaseAll()
    this.patch = patch
    this.apply()
  }

  apply() {
    const patch = this.patch
    const random = patch.lfoShape === 'random'
    if (!random && this.lfo.type !== patch.lfoShape)
      this.lfo.type = patch.lfoShape
    this.lfo.frequency.value = patch.lfoRate
    this.randomClock.frequency.value = patch.lfoRate
    this.lfoWave.gain.value = random ? 0 : 1
    this.lfoRandom.gain.value = random ? 1 : 0

    this.lfoPitch.gain.value = patch.lfoToPitch ? patch.lfoPitch * 50 : 0
    this.lfoFilter.gain.value = patch.lfoToFilter
      ? patch.lfoFilter * patch.cutoff * this.light
      : 0
    this.lfoAmp.gain.value = patch.lfoToAmp ? patch.lfoAmp * 0.5 : 0
    this.out.volume.value = patch.vol
    this.voices.forEach((voice) => voice.apply(patch))
  }

  // Свободный голос: не зажат и освободится раньше всех
  pickVoice() {
    const free = this.voices.filter((voice) => !voice.held)
    const pool = free.length ? free : this.voices
    return pool.reduce((a, b) => (b.busyUntil < a.busyUntil ? b : a))
  }

  triggerAttackRelease(notes, duration, time, velocity = 0.8) {
    const seconds = Tone.Time(duration).toSeconds()
    ;[].concat(notes).forEach((note) => {
      const voice = this.pickVoice()
      voice.start(Tone.Frequency(note).toFrequency(), time, velocity)
      voice.stop(time + seconds)
      voice.held = false
    })
  }

  // Нота звучит, пока держишь клавишу
  triggerAttack(note, time, velocity = 0.8) {
    this.triggerRelease(note, time)
    const voice = this.pickVoice()
    voice.start(Tone.Frequency(note).toFrequency(), time, velocity)
    this.heldNotes.set(note, voice)
  }

  triggerRelease(note, time) {
    const voice = this.heldNotes.get(note)
    if (!voice) return
    voice.stop(time)
    this.heldNotes.delete(note)
  }

  releaseAll() {
    const now = Tone.now()
    this.voices.forEach((voice) => voice.stop(now))
    this.heldNotes.clear()
  }
  // Убрать синтезатор (например, стёртую дорожку записи)
  dispose() {
    this.randomClock.dispose()
    this.voices.forEach((voice) => voice.dispose())
    ;[this.noise, this.lfo, this.random, this.out].forEach((node) =>
      node.dispose()
    )
    ;[
      this.lfoWave,
      this.lfoRandom,
      this.lfoPitch,
      this.lfoFilter,
      this.lfoAmp
    ].forEach((node) => node.dispose())
  }
}

export { PolySynth }
