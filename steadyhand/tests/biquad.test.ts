import { describe, expect, it } from 'vitest';
import { Biquad, lowpassCoefficients, magnitudeAt, notchCoefficients } from '../src/dsp/biquad';

const FS = 120;

describe('biquad', () => {
  it('low-pass passes 0 Hz and is 3 dB down at the cutoff', () => {
    const c = lowpassCoefficients(5, FS);
    expect(magnitudeAt(c, 0, FS)).toBeCloseTo(1, 10);
    expect(magnitudeAt(c, 5, FS)).toBeCloseTo(Math.SQRT1_2, 6);
    expect(magnitudeAt(c, 12, FS)).toBeLessThan(0.18);
  });

  it('notch nulls its centre, passes 0 Hz, and is flat at zero depth', () => {
    const full = notchCoefficients(6, FS, 0.9, 1);
    expect(magnitudeAt(full, 6, FS)).toBeLessThan(1e-9);
    expect(magnitudeAt(full, 0, FS)).toBeCloseTo(1, 10);
    const none = notchCoefficients(6, FS, 0.9, 0);
    for (const hz of [1, 6, 20]) expect(magnitudeAt(none, hz, FS)).toBeCloseTo(1, 10);
  });

  it('measured output agrees with the computed response', () => {
    const c = lowpassCoefficients(5, FS);
    const f = new Biquad(c);
    let peak = 0;
    for (let i = 0; i < 1200; i++) {
      const y = f.process(Math.sin((2 * Math.PI * 8 * i) / FS));
      if (i > 600) peak = Math.max(peak, Math.abs(y));
    }
    expect(peak).toBeCloseTo(magnitudeAt(c, 8, FS), 2);
  });

  it('does not move a resting cursor when retuned', () => {
    const f = new Biquad(lowpassCoefficients(14, FS));
    f.reset(600);
    for (let i = 0; i < 200; i++) {
      f.setCoefficients(i % 2 ? lowpassCoefficients(4, FS) : notchCoefficients(5 + (i % 7), FS, 0.9, 1));
      expect(f.process(600)).toBeCloseTo(600, 6);
    }
  });
});
