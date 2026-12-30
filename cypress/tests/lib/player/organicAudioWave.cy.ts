import { organicWavePath, OrganicAudioTap, WAVE_BANDS } from '@/lib/player/organicAudioWave'

describe('organic audio wave', () => {
  const quietBands = new Float32Array(WAVE_BANDS)
  const lowBands = new Float32Array(WAVE_BANDS)
  const highBands = new Float32Array(WAVE_BANDS)
  lowBands[0] = 1
  highBands[WAVE_BANDS - 1] = 1

  it('returns to the same neutral contour at silence, irrespective of spectrum', () => {
    expect(organicWavePath(lowBands, 0)).to.equal(organicWavePath(quietBands, 0))
    expect(organicWavePath(highBands, 0)).to.equal(organicWavePath(quietBands, 0))
  })

  it('changes with signal level and frequency, not with time', () => {
    expect(organicWavePath(lowBands, 0.3)).not.to.equal(organicWavePath(lowBands, 0.8))
    expect(organicWavePath(lowBands, 0.8)).not.to.equal(organicWavePath(highBands, 0.8))
    expect(organicWavePath(lowBands, 0.8)).to.equal(organicWavePath(lowBands, 0.8))
    expect(organicWavePath(lowBands, 0.8)).to.match(/^M .* Z$/)
  })

  it('does not simulate a waveform when there is no local player', () => {
    const tap = new OrganicAudioTap()
    expect(tap.read(null)).to.equal(null)
    tap.destroy()
  })
})
