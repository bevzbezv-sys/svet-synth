import * as Tone from 'tone'

// Свой движок: один голос — одна нота,
// синтезатор — несколько голосов с общим шумом, общим LFO и одним патчем

function waveType(wave, pulseWidth) {
  if (wave === 'square')
    return { type: 'pulse', width: (pulseWidth - 0.5) * 1.8 }
  return { type: wave }
}

// Голос: два осциллятора и шум → фильтр → усилитель
class EngineVoice {
  constructor(synth) {
    this.synth = synth
    this.filter = new Tone.Filter({ type: 'lowpass', rolloff: -24 })
    this.amp = new Tone.AmplitudeEnvelope().connect(synth.out)
    this.filter.connect(this.amp)

    this.mixA = new Tone.Gain().connect(this.filter)
    this.mixB = new Tone.Gain().connect(this.filter)
    this.mixNoise = new Tone.Gain().connect(this.filter)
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

    // Poly-Mod: осциллятор B и огибающая фильтра раскачивают частоту A
    this.polyModB = new Tone.Gain(0).connect(this.oscA.frequency)
    this.oscB.connect(this.polyModB)
    this.polyModEnvelope = new Tone.Gain(0).connect(this.oscA.frequency)
    this.filterEnvelope.connect(this.polyModEnvelope)

    // Общий LFO синтезатора
    synth.lfoPitch.connect(this.oscA.detune)
    synth.lfoPitch.connect(this.oscB.detune)
    synth.lfoFilter.connect(this.filter.frequency)

    this.busyUntil = 0
    this.lastFrequency = 0
  }

  apply(patch) {
    this.oscA.set(waveType(patch.aWave, patch.aPw))
    this.oscB.set(waveType(patch.bWave, 0.5))
    this.mixA.gain.value = patch.mixA * 0.5
    this.mixB.gain.value = patch.mixB * 0.5
    this.mixNoise.gain.value = patch.mixNoise * 0.5
    this.filter.Q.value = 0.5 + patch.res * 17
    this.filterEnvelope.set({
      attack: patch.fA,
      decay: patch.fD,
      sustain: patch.fS,
      release: patch.fR
    })
    this.amp.set({
      attack: patch.aA,
      decay: patch.aD,
      sustain: patch.aS,
      release: patch.aR
    })
    // Призма разводит осцилляторы A и B
    this.oscB.detune.value = patch.bFine * 40 + this.synth.prism * 25
  }

  play(frequency, duration, time, velocity) {
    const patch = this.synth.patch
    const ratioB = Math.pow(2, patch.bSemi / 12)
    const targets = [
      [this.oscA, frequency, this.lastFrequency],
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
    const cutoff = Math.min(14000, patch.cutoff * this.synth.light)
    this.filter.frequency.setValueAtTime(cutoff, time)
    this.filterEnvelopeAmount.gain.setValueAtTime(
      cutoff * (Math.pow(2, patch.fEnv * 5) - 1),
      time
    )
    this.polyModB.gain.setValueAtTime(frequency * patch.pmB * 3, time)
    this.polyModEnvelope.gain.setValueAtTime(frequency * patch.pmEnv * 2, time)

    this.filterEnvelope.triggerAttackRelease(duration, time)
    this.amp.triggerAttackRelease(duration, time, velocity)
    this.busyUntil = time + duration + patch.aR
  }

  release(time) {
    this.amp.triggerRelease(time)
    this.filterEnvelope.triggerRelease(time)
    this.busyUntil = 0
  }
}

// Полифонический синтезатор: несколько голосов, общий шум, общий LFO, свой патч
class EngineSynth {
  constructor(patch, polyphony, destination) {
    this.patch = patch
    this.light = 1
    this.prism = 0
    this.out = new Tone.Volume(patch.vol).connect(destination)
    this.noise = new Tone.Noise('white').start()
    this.lfo = new Tone.LFO({
      frequency: patch.lfoRate,
      min: -1,
      max: 1
    }).start()
    this.lfoPitch = new Tone.Gain(0)
    this.lfoFilter = new Tone.Gain(0)
    this.lfo.connect(this.lfoPitch)
    this.lfo.connect(this.lfoFilter)
    this.voices = Array.from(
      { length: polyphony },
      () => new EngineVoice(this)
    )
    this.apply()
  }

  apply() {
    const patch = this.patch
    this.lfo.frequency.value = patch.lfoRate
    this.lfoPitch.gain.value = patch.lfoFreq * 50
    this.lfoFilter.gain.value = patch.lfoFilter * patch.cutoff * this.light
    this.voices.forEach((voice) => voice.apply(patch))
  }

  triggerAttackRelease(notes, duration, time, velocity = 0.8) {
    ;[].concat(notes).forEach((note) => {
      // Нота достаётся голосу, который освободится раньше всех
      const voice = this.voices.reduce((a, b) =>
        b.busyUntil < a.busyUntil ? b : a
      )
      voice.play(
        Tone.Frequency(note).toFrequency(),
        Tone.Time(duration).toSeconds(),
        time,
        velocity
      )
    })
  }

  releaseAll() {
    const now = Tone.now()
    this.voices.forEach((voice) => voice.release(now))
  }
}

export { EngineSynth }
