/**
 * In-place, iterative radix-2 Cooley-Tukey FFT plus the Hann window and the
 * two-dimensional spectrum used for tremor analysis. No dependencies.
 */

export function isPowerOfTwo(n: number): boolean {
  return Number.isInteger(n) && n > 0 && (n & (n - 1)) === 0;
}

interface Twiddles {
  cos: Float64Array;
  sin: Float64Array;
}

const twiddleCache = new Map<number, Twiddles>();

function twiddlesFor(n: number): Twiddles {
  let t = twiddleCache.get(n);
  if (!t) {
    const half = n >> 1;
    t = { cos: new Float64Array(half), sin: new Float64Array(half) };
    for (let i = 0; i < half; i++) {
      const angle = (-2 * Math.PI * i) / n;
      t.cos[i] = Math.cos(angle);
      t.sin[i] = Math.sin(angle);
    }
    twiddleCache.set(n, t);
  }
  return t;
}

/** Forward transform of re + i*im, in place. Length must be a power of two. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  if (!isPowerOfTwo(n) || im.length !== n) {
    throw new RangeError(`FFT needs two arrays of equal power-of-two length, got ${n} and ${im.length}`);
  }

  // Bit-reversal permutation.
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  // Butterflies, from length 2 up to n.
  const { cos, sin } = twiddlesFor(n);
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const stride = n / len;
    for (let start = 0; start < n; start += len) {
      for (let k = 0; k < half; k++) {
        const wr = cos[k * stride];
        const wi = sin[k * stride];
        const a = start + k;
        const b = a + half;
        const xr = re[b] * wr - im[b] * wi;
        const xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
    }
  }
}

const hannCache = new Map<number, Float64Array>();

export function hannWindow(n: number): Float64Array {
  let w = hannCache.get(n);
  if (!w) {
    w = new Float64Array(n);
    for (let i = 0; i < n; i++) w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / n));
    hannCache.set(n, w);
  }
  return w;
}

/** Subtracts the least-squares straight line, so slow drift does not leak into the tremor band. */
export function detrend(x: Float64Array): void {
  const n = x.length;
  if (n < 2) return;
  const mid = (n - 1) / 2;
  let mean = 0;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) mean += x[i];
  mean /= n;
  for (let i = 0; i < n; i++) {
    const d = i - mid;
    sxy += d * x[i];
    sxx += d * d;
  }
  const slope = sxy / sxx;
  for (let i = 0; i < n; i++) x[i] -= mean + slope * (i - mid);
}

export interface Spectrum {
  /** Hz between neighbouring bins. */
  binHz: number;
  /**
   * One-sided power per bin in px^2, x and y combined. Scaled so that the sum
   * over a band is the mean-square displacement inside that band.
   */
  power: Float64Array;
}

/** Transform length. Windows shorter than this are zero-padded, giving finer bin spacing. */
export const FFT_SIZE = 1024;

/**
 * Power spectrum of a planar signal.
 *
 * x and y go through one complex FFT as z = x + iy, and the +f and -f halves are
 * added. The result does not depend on the direction the hand shakes in. Using the
 * magnitude sqrt(x^2 + y^2) instead would rectify a straight-line tremor and report
 * twice its true frequency.
 */
export function planarSpectrum(x: Float64Array, y: Float64Array, sampleRate: number): Spectrum {
  const n = x.length;
  const size = FFT_SIZE;
  if (n > size) throw new RangeError(`Window of ${n} samples exceeds FFT size ${size}`);
  const dx = Float64Array.from(x);
  const dy = Float64Array.from(y);
  detrend(dx);
  detrend(dy);

  const w = hannWindow(n);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  let windowEnergy = 0;
  for (let i = 0; i < n; i++) {
    re[i] = dx[i] * w[i];
    im[i] = dy[i] * w[i];
    windowEnergy += w[i] * w[i];
  }
  fft(re, im);

  const half = size >> 1;
  const power = new Float64Array(half);
  const scale = windowEnergy > 0 ? 1 / (size * windowEnergy) : 0;
  power[0] = (re[0] * re[0] + im[0] * im[0]) * scale;
  for (let k = 1; k < half; k++) {
    const m = size - k;
    power[k] = (re[k] * re[k] + im[k] * im[k] + re[m] * re[m] + im[m] * im[m]) * scale;
  }
  return { binHz: sampleRate / size, power };
}
