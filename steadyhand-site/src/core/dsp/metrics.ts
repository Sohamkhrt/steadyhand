import { planarSpectrum, type Spectrum } from './fft';

/** Clinical tremor band, Hz. */
export const TREMOR_BAND = { low: 4, high: 12 } as const;
/** Peaks are searched slightly outside the band so an out-of-band rhythm is reported as such. */
const SEARCH_BAND = { low: 2.6, high: 13 } as const;

/** RMS below this is treated as a steady hand: about the resolution of a mouse. */
export const MIN_TREMOR_RMS_PX = 1;
/** Share of the band's energy that must sit within 1.2 Hz of the peak to call it rhythmic. */
const MIN_CONCENTRATION = 0.4;

/** Mean-square displacement inside a band, px^2. */
export function bandPower(s: Spectrum, lowHz: number, highHz: number): number {
  const from = Math.max(1, Math.ceil(lowHz / s.binHz));
  const to = Math.min(s.power.length - 1, Math.floor(highHz / s.binHz));
  let sum = 0;
  for (let k = from; k <= to; k++) sum += s.power[k];
  return sum;
}

/**
 * Frequency of the strongest local maximum in the search band, or null when there is none.
 *
 * Bins are weighted by f^2, which turns displacement power into velocity power. Slow
 * intended movement is large in displacement but not in velocity, so it cannot mask the
 * tremor peak. A parabola through the log of the top three bins refines the estimate.
 */
export function peakFrequency(s: Spectrum): number | null {
  const v = (k: number) => s.power[k] * k * k;
  const from = Math.max(1, Math.ceil(SEARCH_BAND.low / s.binHz));
  const to = Math.min(s.power.length - 2, Math.floor(SEARCH_BAND.high / s.binHz));
  let best = -1;
  let bestValue = 0;
  for (let k = from; k <= to; k++) {
    const p = v(k);
    if (p > bestValue && p >= v(k - 1) && p > v(k + 1)) {
      best = k;
      bestValue = p;
    }
  }
  if (best < 0) return null;
  // Interpolate on unweighted power: the f^2 weight would pull the estimate upwards.
  const l = Math.log(s.power[best - 1] + 1e-300);
  const c = Math.log(s.power[best] + 1e-300);
  const r = Math.log(s.power[best + 1] + 1e-300);
  const curve = l - 2 * c + r;
  const shift = curve < 0 ? Math.max(-1.5, Math.min(1.5, (0.5 * (l - r)) / curve)) : 0;
  return (best + shift) * s.binHz;
}

export interface TremorReading {
  /** Dominant tremor frequency, or null when no rhythmic tremor is present. */
  peakHz: number | null;
  /** RMS displacement of the removed signal inside 4-12 Hz, px. */
  tremorRms: number;
  /** RMS of the raw path inside 4-12 Hz, px. */
  rawJitter: number;
  /** RMS of the steadied path inside 4-12 Hz, px. */
  filteredJitter: number;
  /** 100 * (1 - filteredJitter / rawJitter), or null when the raw path has no jitter to remove. */
  suppression: number | null;
}

export function readingFromSpectra(raw: Spectrum, filtered: Spectrum, residual: Spectrum): TremorReading {
  const { low, high } = TREMOR_BAND;
  const rawJitter = Math.sqrt(bandPower(raw, low, high));
  const filteredJitter = Math.sqrt(bandPower(filtered, low, high));
  const tremorRms = Math.sqrt(bandPower(residual, low, high));

  let peakHz = peakFrequency(residual);
  if (peakHz !== null) {
    const near = bandPower(residual, peakHz - 1.2, peakHz + 1.2);
    const all = bandPower(residual, SEARCH_BAND.low, SEARCH_BAND.high);
    if (Math.sqrt(near) < MIN_TREMOR_RMS_PX || near < MIN_CONCENTRATION * all) peakHz = null;
  }

  return {
    peakHz,
    tremorRms,
    rawJitter,
    filteredJitter,
    suppression: rawJitter >= MIN_TREMOR_RMS_PX ? 100 * Math.max(0, 1 - filteredJitter / rawJitter) : null,
  };
}

export interface PlanarSignal {
  x: Float64Array;
  y: Float64Array;
}

/** Welch average: mean spectrum of half-overlapping windows across a whole recording. */
export function averagedSpectrum(signal: PlanarSignal, sampleRate: number, windowSize = 256): Spectrum {
  const n = signal.x.length;
  const size = Math.min(windowSize, n);
  const hop = Math.max(1, size >> 1);
  let sum: Spectrum | null = null;
  let count = 0;
  for (let start = 0; start + size <= n; start += hop) {
    const s = planarSpectrum(signal.x.subarray(start, start + size), signal.y.subarray(start, start + size), sampleRate);
    if (!sum) sum = s;
    else for (let k = 0; k < s.power.length; k++) sum.power[k] += s.power[k];
    count++;
  }
  if (!sum) return planarSpectrum(new Float64Array(0), new Float64Array(0), sampleRate);
  for (let k = 0; k < sum.power.length; k++) sum.power[k] /= count;
  return sum;
}

export function pathLength(x: ArrayLike<number>, y: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 1; i < x.length; i++) sum += Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]);
  return sum;
}

/** Path length divided by the ideal length. 1 is a perfect trace; shaking makes it longer. */
export function tortuosity(length: number, idealLength: number): number | null {
  return idealLength > 0 ? length / idealLength : null;
}

export type TremorBand = 'none' | 'below' | 'parkinsonian' | 'essential';

export function classifyTremor(peakHz: number | null): TremorBand {
  if (peakHz === null) return 'none';
  if (peakHz < TREMOR_BAND.low) return 'below';
  return peakHz < 6 ? 'parkinsonian' : 'essential';
}

export const BAND_LABEL: Record<TremorBand, string> = {
  none: 'No rhythmic tremor detected',
  below: 'Below the 4–12 Hz tremor band',
  parkinsonian: '4–6 Hz, resting / Parkinsonian range',
  essential: '6–12 Hz, essential tremor range',
};
