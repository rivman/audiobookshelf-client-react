/** A closed, periodic contour driven by the current spectrum, not by time or a loop. */
export const WAVE_BANDS = 8

export function organicWavePath(bands: ArrayLike<number>, level: number): string {
  const amplitude = Math.max(0, Math.min(1, level))
  const baseRadius = 42
  const maxPeak = 12

  const angles = [0.25, 1.08, 1.65, 2.85, 4.12, 4.50, 5.60, 6.02]
  const widths = [0.12, 0.09, 0.14, 0.11, 0.15, 0.085, 0.13, 0.10]

  const values = Array.from({ length: WAVE_BANDS }, (_, i) =>
    Math.max(0, Math.min(1, bands[i] || 0))
  )

  const ranked = values
    .map((value, index) => ({ value, index }))
    .sort((a, b) => b.value - a.value)

  const strongest = ranked[0]?.value || 0
  const threshold = Math.min(
    strongest * 0.8,
    Math.max(0.16, strongest * 0.45, ranked[4]?.value || 0)
  )

  const selected = new Set(ranked.slice(0, 4).map((band) => band.index))

  const points = Array.from({ length: 160 }, (_, i) => {
    const angle = i * 2 * Math.PI / 160
    let peak = 0

    for (let j = 0; j < WAVE_BANDS; j++) {
      if (!selected.has(j)) continue

      const strength = Math.max(0, Math.min(1,
        (values[j] - threshold) / Math.max(0.15, strongest - threshold)
      ))

      const distance = Math.atan2(
        Math.sin(angle - angles[j]),
        Math.cos(angle - angles[j])
      )

      const profile = Math.exp(
        -Math.pow(Math.abs(distance) / widths[j], 1.55)
      )

      peak = Math.max(
        peak,
        maxPeak * amplitude * Math.pow(strength, 0.8) * profile
      )
    }

    const radius = baseRadius + peak

    return [
      (60 + radius * Math.cos(angle)).toFixed(2),
      (60 + radius * Math.sin(angle)).toFixed(2)
    ].join(" ")
  })

  return "M " + points.join(" L ") + " Z"
}

type CapturableAudio = HTMLAudioElement & {
  captureStream?: () => MediaStream
  mozCaptureStream?: () => MediaStream
}

/**
 * Analyse a copy of the media stream. Never route the original media element
 * through an AudioContext: unsupported capture must not silence playback.
 */
export class OrganicAudioTap {
  private context: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private silentOutput: GainNode | null = null
  private source: MediaStreamAudioSourceNode | null = null
  private stream: MediaStream | null = null
  private audio: HTMLAudioElement | null = null
  private src = ''
  private track: MediaStreamTrack | null = null
  private spectrum = new Float32Array(512)
  private waveform = new Float32Array(1024)
  private bands = new Float32Array(WAVE_BANDS)
  private level = 0
  private unavailableSince = 0

  resume = () => {
    if (this.context?.state === 'suspended') void this.context.resume().catch(() => {})
  }

  private releaseStream() {
    this.source?.disconnect()
    this.source = null
    this.track = null
    this.stream?.getTracks().forEach((track) => track.stop())
    this.stream = null
  }

  resetEnvelope() {
    this.bands.fill(0)
    this.level = 0
    this.unavailableSince = 0
  }

  private attach(audio: CapturableAudio) {
    this.releaseStream()
    this.audio = audio
    this.src = audio.currentSrc
    this.bands.fill(0)
    this.level = 0

    const capture = audio.captureStream ?? audio.mozCaptureStream
    if (!capture || typeof AudioContext === 'undefined') return

    try {
      this.stream = capture.call(audio)
      if (!this.context) {
        this.context = new AudioContext()
        this.analyser = this.context.createAnalyser()
        this.analyser.fftSize = 1024
        this.analyser.smoothingTimeConstant = 0.65
        this.silentOutput = this.context.createGain()
        this.silentOutput.gain.value = 0
        this.analyser.connect(this.silentOutput)
        this.silentOutput.connect(this.context.destination)
      }
      this.resume()
    } catch {
      this.releaseStream()
    }
  }

  /** Return null when analysis is unavailable; never substitute fake motion. */
  read(audio: HTMLAudioElement | null): string | null {
    if (!audio) {
      this.releaseStream()
      this.audio = null
      return null
    }

    if (audio.paused || audio.ended) return null
    if (audio !== this.audio || audio.currentSrc !== this.src) this.attach(audio)
    if (!this.context || !this.analyser || !this.stream) return null

    const track = this.stream.getAudioTracks().find((candidate) => candidate.readyState === 'live') ?? null
    if (track !== this.track) {
      this.source?.disconnect()
      this.source = null
      this.track = null
      if (track) {
        try {
          this.source = this.context.createMediaStreamSource(new MediaStream([track]))
          this.source.connect(this.analyser)
          this.track = track
        } catch {
          return null
        }
      }
    }

    const ready = audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA && !audio.seeking

    if (ready && (!track || track.muted)) {
      if (!this.unavailableSince) this.unavailableSince = performance.now()
      if (performance.now() - this.unavailableSince > 1500) {
        this.resetEnvelope()
        this.attach(audio)
        return null
      }
    } else {
      this.unavailableSince = 0
    }

    if (!this.source || this.context.state !== 'running') return null

    let targetLevel = 0
    const audible = audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA && !audio.seeking && !track?.muted
    if (audible) {
      this.analyser.getFloatTimeDomainData(this.waveform)
      let sum = 0
      for (const sample of this.waveform) sum += sample * sample
      const rms = Math.sqrt(sum / this.waveform.length)
      // Suppress near-silence and preserve a generous range for spoken voices.
      targetLevel = Math.min(1, Math.max(0, rms - 0.002) ** 0.45 * 5)
      this.analyser.getFloatFrequencyData(this.spectrum)
    }

    const levelSmoothing = targetLevel > this.level ? 0.45 : 0.20
    this.level += (targetLevel - this.level) * levelSmoothing
    const binHz = this.context.sampleRate / this.analyser.fftSize
    for (let i = 0; i < WAVE_BANDS; i++) {
      const minHz = 80 * (8000 / 80) ** (i / WAVE_BANDS)
      const maxHz = 80 * (8000 / 80) ** ((i + 1) / WAVE_BANDS)
      const low = Math.max(1, Math.floor(minHz / binHz))
      const high = Math.min(this.spectrum.length, Math.max(low + 1, Math.ceil(maxHz / binHz)))
      let peak = -Infinity
      if (audible) {
        for (let j = low; j < high; j++) peak = Math.max(peak, this.spectrum[j])
      }
      const target = Math.max(0, Math.min(1, (peak + 85) / 65))
      this.bands[i] += (target - this.bands[i]) * (target > this.bands[i] ? 0.5 : 0.22)
    }
    return organicWavePath(this.bands, this.level < 0.005 ? 0 : this.level)
  }

  destroy() {
    this.releaseStream()
    this.analyser?.disconnect()
    this.silentOutput?.disconnect()
    if (this.context && this.context.state !== 'closed') void this.context.close().catch(() => {})
    this.context = null
    this.analyser = null
    this.silentOutput = null
    this.audio = null
  }
}
