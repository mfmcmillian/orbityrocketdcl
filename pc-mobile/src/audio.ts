/**
 * Sound made in the browser with Web Audio: engine, effects and a slow ambient score. Nothing is loaded
 * from files, so these are the cues to replace when recorded audio is added.
 */

/** Notes of the catch chime: a major pentatonic scale, climbing with each planet reached. */
const CHIME = [0, 2, 4, 7, 9]
const CHIME_ROOT = 523.25

/** The score's chords, as semitones above A1. Each lasts one bar. */
const CHORDS = [
  [0, 12, 19, 22, 26, 27],
  [-4, 8, 15, 19, 24, 27],
  [3, 15, 22, 26, 31, 34],
  [-2, 10, 17, 26, 29, 31]
]
const BAR = 9.6
const BEAT = BAR / 32
const pitch = (semitones: number) => 55 * 2 ** (semitones / 12)

export class Sound {
  muted = false
  private context?: AudioContext
  private master!: GainNode
  private effects!: GainNode
  private music!: GainNode
  private lead!: GainNode
  private echo!: GainNode
  private engine!: GainNode
  private engineTone!: BiquadFilterNode
  private noise!: AudioBuffer
  private nextBar = 0
  private bar = 0

  /** Browsers only allow sound after a tap or key press, so call this from one. */
  unlock(): void {
    if (!this.context) this.build()
    if (this.context!.state === 'suspended' && !document.hidden) void this.context!.resume()
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    if (this.context) this.master.gain.setTargetAtTime(muted ? 0 : 0.9, this.context.currentTime, 0.03)
  }

  /** Quiets everything while the page is hidden or the game is paused. */
  setActive(active: boolean): void {
    if (!this.context) return
    if (active) void this.context.resume()
    else void this.context.suspend()
  }

  /** 0 is silent, around 0.25 is the idle burn in orbit, 1 is full thrust. */
  setThrust(level: number): void {
    if (!this.context) return
    const now = this.context.currentTime
    this.engine.gain.setTargetAtTime(level * 0.55, now, 0.08)
    this.engineTone.frequency.setTargetAtTime(220 + level * 1100, now, 0.1)
  }

  /** Brings the melody in during a run and leaves only the pads on the menus. */
  setPlaying(playing: boolean): void {
    if (this.context) this.lead.gain.setTargetAtTime(playing ? 1 : 0.25, this.context.currentTime, 0.8)
  }

  click(): void {
    this.tone('sine', 620, 880, 0.07, 0.14)
  }

  launch(): void {
    if (!this.context) return
    this.sweep('bandpass', 500, 2800, 0.34, 0.95, 1.1)
    this.tone('triangle', 150, 640, 0.26, 0.3)
  }

  /** `step` counts the planets reached this run; the chime climbs the scale with it. */
  capture(step: number, bonus: boolean): void {
    if (!this.context) return
    const octave = Math.floor(step / CHIME.length) % 2
    const note = CHIME_ROOT * 2 ** (CHIME[step % CHIME.length] / 12 + octave)
    this.tone('sine', note, note, 0.5, 0.26, true)
    this.tone('sine', note * 2, note * 2, 0.3, 0.09, true)
    this.tone('sine', 150, 82, 0.12, 0.3)
    if (bonus) this.tone('triangle', note * 1.5, note * 1.5, 0.55, 0.12, true, 0.09)
  }

  graze(): void {
    if (!this.context) return
    this.sweep('highpass', 2400, 5200, 0.16, 0.4, 0.7)
    this.tone('sawtooth', 1300, 520, 0.14, 0.07)
  }

  /** The engine dying away when the rocket drifts out of reach. */
  fade(): void {
    if (!this.context) return
    this.tone('triangle', 440, 70, 1.1, 0.22)
    this.sweep('lowpass', 900, 90, 1.0, 0.3, 0.6)
  }

  crash(): void {
    if (!this.context) return
    this.sweep('lowpass', 2200, 110, 1.3, 0.95, 0.6)
    this.sweep('highpass', 1800, 900, 0.3, 0.3, 0.7, 0.03)
    this.tone('sine', 120, 30, 0.8, 0.8)
  }

  private build(): void {
    const context = new AudioContext()
    this.context = context

    const limiter = context.createDynamicsCompressor()
    limiter.threshold.value = -10
    limiter.ratio.value = 12
    limiter.attack.value = 0.003
    limiter.release.value = 0.2
    limiter.connect(context.destination)

    this.master = context.createGain()
    this.master.gain.value = this.muted ? 0 : 0.9
    this.master.connect(limiter)

    this.effects = context.createGain()
    this.effects.gain.value = 0.7
    this.effects.connect(this.master)

    this.music = context.createGain()
    this.music.gain.value = 0.4
    this.music.connect(this.master)

    // A feedback delay: chimes and the melody ring on after they sound.
    const delay = context.createDelay(1)
    delay.delayTime.value = BEAT * 1.5
    const feedback = context.createGain()
    feedback.gain.value = 0.38
    const damp = context.createBiquadFilter()
    damp.type = 'lowpass'
    damp.frequency.value = 2400
    this.echo = context.createGain()
    this.echo.gain.value = 0.5
    this.echo.connect(delay)
    delay.connect(damp)
    damp.connect(feedback)
    feedback.connect(delay)
    damp.connect(this.master)

    this.lead = context.createGain()
    this.lead.gain.value = 0.25
    this.lead.connect(this.music)
    this.lead.connect(this.echo)

    const length = context.sampleRate * 2
    this.noise = context.createBuffer(1, length, context.sampleRate)
    const samples = this.noise.getChannelData(0)
    for (let i = 0; i < length; i++) samples[i] = Math.random() * 2 - 1

    const hiss = context.createBufferSource()
    hiss.buffer = this.noise
    hiss.loop = true
    this.engineTone = context.createBiquadFilter()
    this.engineTone.type = 'lowpass'
    this.engineTone.frequency.value = 220
    this.engine = context.createGain()
    this.engine.gain.value = 0
    hiss.connect(this.engineTone)
    this.engineTone.connect(this.engine)
    this.engine.connect(this.effects)
    hiss.start()

    this.nextBar = context.currentTime + 0.1
    window.setInterval(() => this.schedule(), 250)
    this.schedule()
  }

  /** Queues the score a little ahead of the clock, one bar at a time. */
  private schedule(): void {
    const context = this.context!
    if (context.state !== 'running') return
    if (this.nextBar < context.currentTime - 1) this.nextBar = context.currentTime + 0.1
    while (this.nextBar < context.currentTime + 1) {
      this.playBar(CHORDS[this.bar % CHORDS.length], this.nextBar, this.bar)
      this.nextBar += BAR
      this.bar++
    }
  }

  private playBar(chord: number[], start: number, bar: number): void {
    const context = this.context!
    const [root, ...upper] = chord

    const warmth = context.createBiquadFilter()
    warmth.type = 'lowpass'
    warmth.frequency.setValueAtTime(420, start)
    warmth.frequency.linearRampToValueAtTime(950, start + BAR / 2)
    warmth.frequency.linearRampToValueAtTime(420, start + BAR)
    const swell = context.createGain()
    swell.gain.setValueAtTime(0, start)
    swell.gain.linearRampToValueAtTime(0.11, start + 2.4)
    swell.gain.setValueAtTime(0.11, start + BAR - 1.5)
    swell.gain.linearRampToValueAtTime(0, start + BAR + 1.6)
    warmth.connect(swell)
    swell.connect(this.music)
    for (const semitones of upper.slice(0, 4)) {
      for (const detune of [-7, 7]) {
        const voice = context.createOscillator()
        voice.type = 'sawtooth'
        voice.frequency.value = pitch(semitones)
        voice.detune.value = detune
        voice.connect(warmth)
        voice.start(start)
        voice.stop(start + BAR + 1.7)
      }
    }

    const bass = context.createOscillator()
    bass.type = 'sine'
    bass.frequency.value = pitch(root + 12)
    const weight = context.createGain()
    weight.gain.setValueAtTime(0, start)
    weight.gain.linearRampToValueAtTime(0.2, start + 0.6)
    weight.gain.linearRampToValueAtTime(0, start + BAR + 0.4)
    bass.connect(weight)
    weight.connect(this.music)
    bass.start(start)
    bass.stop(start + BAR + 0.5)

    // The melody walks up and down the chord, resting on some beats so it breathes.
    const pattern = [0, 2, 4, 3, 1, 2, 4, -1]
    for (let beat = 0; beat < 32; beat++) {
      const index = pattern[(beat + bar) % pattern.length]
      if (index < 0 || (beat % 8 === 5 && bar % 2 === 1)) continue
      const at = start + beat * BEAT
      const pluck = context.createOscillator()
      pluck.type = 'triangle'
      pluck.frequency.value = pitch(upper[index % upper.length] + 12)
      const envelope = context.createGain()
      envelope.gain.setValueAtTime(0, at)
      envelope.gain.linearRampToValueAtTime(beat % 4 === 0 ? 0.075 : 0.05, at + 0.012)
      envelope.gain.exponentialRampToValueAtTime(0.0008, at + 0.5)
      pluck.connect(envelope)
      envelope.connect(this.lead)
      pluck.start(at)
      pluck.stop(at + 0.55)
    }
  }

  /** A pitched blip that glides from `from` to `to` hertz and fades over `seconds`. */
  private tone(
    type: OscillatorType,
    from: number,
    to: number,
    seconds: number,
    level: number,
    ring = false,
    delay = 0
  ): void {
    const context = this.context
    if (!context) return
    const at = context.currentTime + delay
    const voice = context.createOscillator()
    voice.type = type
    voice.frequency.setValueAtTime(from, at)
    voice.frequency.exponentialRampToValueAtTime(to, at + seconds)
    const envelope = context.createGain()
    envelope.gain.setValueAtTime(0, at)
    envelope.gain.linearRampToValueAtTime(level, at + 0.006)
    envelope.gain.exponentialRampToValueAtTime(0.0008, at + seconds)
    voice.connect(envelope)
    envelope.connect(this.effects)
    if (ring) envelope.connect(this.echo)
    voice.start(at)
    voice.stop(at + seconds + 0.05)
  }

  /** A burst of noise through a filter whose cutoff glides from `from` to `to` hertz. */
  private sweep(
    type: BiquadFilterType,
    from: number,
    to: number,
    seconds: number,
    level: number,
    q: number,
    delay = 0
  ): void {
    const context = this.context!
    const at = context.currentTime + delay
    const source = context.createBufferSource()
    source.buffer = this.noise
    source.loop = true
    const filter = context.createBiquadFilter()
    filter.type = type
    filter.Q.value = q
    filter.frequency.setValueAtTime(from, at)
    filter.frequency.exponentialRampToValueAtTime(to, at + seconds)
    const envelope = context.createGain()
    envelope.gain.setValueAtTime(0, at)
    envelope.gain.linearRampToValueAtTime(level, at + 0.015)
    envelope.gain.exponentialRampToValueAtTime(0.0008, at + seconds)
    source.connect(filter)
    filter.connect(envelope)
    envelope.connect(this.effects)
    source.start(at, Math.random())
    source.stop(at + seconds + 0.05)
  }
}
