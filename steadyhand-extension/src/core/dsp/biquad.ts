/** Second-order IIR sections (RBJ Audio EQ Cookbook). */

export interface BiquadCoefficients {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

export function lowpassCoefficients(cutoffHz: number, sampleRate: number, q = Math.SQRT1_2): BiquadCoefficients {
  const w0 = (2 * Math.PI * cutoffHz) / sampleRate;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  return {
    b0: (1 - cos) / 2 / a0,
    b1: (1 - cos) / a0,
    b2: (1 - cos) / 2 / a0,
    a1: (-2 * cos) / a0,
    a2: (1 - alpha) / a0,
  };
}

/**
 * Notch at `centerHz`. `depth` runs from 0 (flat, no effect) to 1 (complete null),
 * which lets the pipeline fade the notch in only when there is tremor to remove.
 */
export function notchCoefficients(centerHz: number, sampleRate: number, q: number, depth = 1): BiquadCoefficients {
  const w0 = (2 * Math.PI * centerHz) / sampleRate;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  const keep = alpha * (1 - depth);
  return {
    b0: (1 + keep) / a0,
    b1: (-2 * cos) / a0,
    b2: (1 - keep) / a0,
    a1: (-2 * cos) / a0,
    a2: (1 - alpha) / a0,
  };
}

/** Gain of a section at one frequency. */
export function magnitudeAt(c: BiquadCoefficients, hz: number, sampleRate: number): number {
  const w = (2 * Math.PI * hz) / sampleRate;
  const c1 = Math.cos(w);
  const s1 = Math.sin(w);
  const c2 = Math.cos(2 * w);
  const s2 = Math.sin(2 * w);
  const num = Math.hypot(c.b0 + c.b1 * c1 + c.b2 * c2, c.b1 * s1 + c.b2 * s2);
  const den = Math.hypot(1 + c.a1 * c1 + c.a2 * c2, c.a1 * s1 + c.a2 * s2);
  return num / den;
}

/**
 * Direct form I on purpose. Its state is past inputs and outputs, so when the
 * coefficients are retuned mid-stroke a cursor resting at x = 600 stays at 600. The
 * transposed forms store coefficient-weighted state and would kick the cursor by a
 * few pixels on every retune.
 */
export class Biquad {
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  constructor(private c: BiquadCoefficients) {}

  setCoefficients(coefficients: BiquadCoefficients): void {
    this.c = coefficients;
  }

  process(x: number): number {
    const { b0, b1, b2, a1, a2 } = this.c;
    const y = b0 * x + b1 * this.x1 + b2 * this.x2 - a1 * this.y1 - a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }

  /** Starts in the steady state for a constant input. Needs unity gain at 0 Hz, which every section here has. */
  reset(value = 0): void {
    this.x1 = this.x2 = this.y1 = this.y2 = value;
  }
}
