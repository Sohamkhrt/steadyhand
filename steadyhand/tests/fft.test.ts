import { describe, expect, it } from 'vitest';
import { fft, planarSpectrum } from '../src/dsp/fft';
import { bandPower, peakFrequency } from '../src/dsp/metrics';
import { seededRandom } from '../src/dsp/tremorSimulator';

const FS = 120;
const sine = (hz: number, amp: number, n = 256, phase = 0) =>
  Float64Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / FS + phase));

describe('radix-2 FFT', () => {
  it('matches a direct DFT', () => {
    const n = 64;
    const random = seededRandom(1);
    const re = Float64Array.from({ length: n }, () => random() - 0.5);
    const im = Float64Array.from({ length: n }, () => random() - 0.5);
    const fr = Float64Array.from(re);
    const fi = Float64Array.from(im);
    fft(fr, fi);
    for (let k = 0; k < n; k++) {
      let sr = 0;
      let si = 0;
      for (let i = 0; i < n; i++) {
        const a = (-2 * Math.PI * k * i) / n;
        sr += re[i] * Math.cos(a) - im[i] * Math.sin(a);
        si += re[i] * Math.sin(a) + im[i] * Math.cos(a);
      }
      expect(fr[k]).toBeCloseTo(sr, 10);
      expect(fi[k]).toBeCloseTo(si, 10);
    }
  });

  it('rejects lengths that are not a power of two', () => {
    expect(() => fft(new Float64Array(12), new Float64Array(12))).toThrow(RangeError);
  });
});

describe('planar spectrum', () => {
  it.each([3.3, 4.7, 5, 6.13, 8, 9.9, 11.6])('finds a %f Hz tone to within 0.05 Hz', (hz) => {
    const s = planarSpectrum(sine(hz, 10), sine(hz, 4, 256, 1), FS);
    expect(Math.abs(peakFrequency(s)! - hz)).toBeLessThan(0.05);
  });

  it('does not double the frequency of a straight-line tremor', () => {
    const s = planarSpectrum(sine(5, 10), sine(5, 10), FS);
    expect(peakFrequency(s)).toBeCloseTo(5, 1);
  });

  it('reports the same result whatever direction the hand shakes in', () => {
    const across = planarSpectrum(sine(6, 10), new Float64Array(256), FS);
    const down = planarSpectrum(new Float64Array(256), sine(6, 10), FS);
    expect(bandPower(across, 4, 12)).toBeCloseTo(bandPower(down, 4, 12), 8);
  });

  it('gives RMS in pixels: a 10 px sine has an RMS of 7.07 px', () => {
    const s = planarSpectrum(sine(6, 10), new Float64Array(256), FS);
    expect(Math.sqrt(bandPower(s, 4, 12))).toBeCloseTo(10 / Math.SQRT2, 1);
  });

  it('ignores slow drift', () => {
    const drift = Float64Array.from({ length: 256 }, (_, i) => 3 * i);
    expect(Math.sqrt(bandPower(planarSpectrum(drift, drift, FS), 4, 12))).toBeLessThan(0.01);
  });
});
