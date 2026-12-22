import { Biquad, lowpassCoefficients, notchCoefficients } from './biquad';
import { planarSpectrum, type Spectrum } from './fft';
import { TremorKalman, type KalmanTuning } from './kalman';
import { MIN_TREMOR_RMS_PX, readingFromSpectra, type TremorReading } from './metrics';
import { PlanarRing } from './ringBuffer';

/** Every input is resampled to this rate before filtering, whatever the device reports. */
export const SAMPLE_RATE = 120;
/** Analysis window: 256 samples, 2.13 seconds. */
export const WINDOW = 256;
/** Samples between spectrum updates (10 per second). */
const ANALYSIS_INTERVAL = 12;

export interface FilterTuning extends KalmanTuning {
  /** Low-pass cutoff used while tremor is present, Hz. */
  cutoffHz: number;
}

/** Maps the single Steadiness control (0-100) to filter settings. */
export function tuningFor(steadiness: number): FilterTuning {
  const t = Math.max(0, Math.min(100, steadiness)) / 100;
  return {
    q: 6000 * Math.pow(1500 / 6000, t),
    r: Math.pow(9, t),
    cutoffHz: 9 * Math.pow(3.5 / 9, t),
  };
}

export const DEFAULT_STEADINESS = 40;

export interface Analysis extends TremorReading {
  /** Spectrum of the removed signal. */
  spectrum: Spectrum;
  /** Spectrum of what is left in the steadied path. */
  remaining: Spectrum;
  /** Frequency the Kalman oscillator and notch are currently tuned to. */
  trackedHz: number;
}

export interface FilteredSample {
  x: number;
  y: number;
}

/**
 * The complete signal chain for one pointer:
 *
 *   raw -> adaptive Kalman -> notch -> low-pass -> filtered
 *   residual = raw - filtered -> Hann window -> FFT -> peak frequency and size
 *                                                        |
 *          Kalman oscillator and notch are retuned  <----+
 */
export class TremorPipeline {
  readonly raw = new PlanarRing(WINDOW * 2);
  readonly filtered = new PlanarRing(WINDOW * 2);
  readonly residual = new PlanarRing(WINDOW * 2);

  private readonly kalman: TremorKalman;
  private readonly notchX: Biquad;
  private readonly notchY: Biquad;
  private readonly lowX: Biquad;
  private readonly lowY: Biquad;
  private readonly out: FilteredSample = { x: 0, y: 0 };

  private trackedHz = 6;
  private presence = 0;
  private sinceAnalysis = 0;
  private started = false;
  private latest: Analysis | null = null;

  constructor(private tuning: FilterTuning) {
    this.kalman = new TremorKalman(SAMPLE_RATE, tuning, this.trackedHz);
    this.notchX = new Biquad(notchCoefficients(this.trackedHz, SAMPLE_RATE, 0.9, 0));
    this.notchY = new Biquad(notchCoefficients(this.trackedHz, SAMPLE_RATE, 0.9, 0));
    this.lowX = new Biquad(lowpassCoefficients(tuning.cutoffHz, SAMPLE_RATE));
    this.lowY = new Biquad(lowpassCoefficients(tuning.cutoffHz, SAMPLE_RATE));
    this.retune(0);
  }

  get analysis(): Analysis | null {
    return this.latest;
  }

  get adaptation(): number {
    return this.kalman.adaptation;
  }

  setTuning(tuning: FilterTuning): void {
    this.tuning = tuning;
    this.kalman.setTuning(tuning);
    this.retune(this.latest?.tremorRms ?? 0);
  }

  process(x: number, y: number): FilteredSample {
    if (!this.started) {
      this.started = true;
      this.kalman.reset(x, y);
      this.notchX.reset(x);
      this.notchY.reset(y);
      this.lowX.reset(x);
      this.lowY.reset(y);
    }
    const k = this.kalman.update(x, y);
    this.out.x = this.lowX.process(this.notchX.process(k.x));
    this.out.y = this.lowY.process(this.notchY.process(k.y));

    this.raw.push(x, y);
    this.filtered.push(this.out.x, this.out.y);
    this.residual.push(x - this.out.x, y - this.out.y);

    if (++this.sinceAnalysis >= ANALYSIS_INTERVAL && this.raw.length >= WINDOW / 4) {
      this.sinceAnalysis = 0;
      this.analyse();
    }
    return this.out;
  }

  private analyse(): void {
    const spectrumOf = (ring: PlanarRing) => {
      const s = ring.latest(WINDOW);
      return planarSpectrum(s.x, s.y, SAMPLE_RATE);
    };
    const spectrum = spectrumOf(this.residual);
    const remaining = spectrumOf(this.filtered);
    const reading = readingFromSpectra(spectrumOf(this.raw), remaining, spectrum);
    if (reading.peakHz !== null) this.trackedHz += 0.35 * (reading.peakHz - this.trackedHz);
    this.latest = { ...reading, spectrum, remaining, trackedHz: this.trackedHz };
    this.retune(reading.peakHz !== null ? reading.tremorRms : 0);
  }

  /** Fades the tremor-specific stages in and out, so a steady hand keeps a near-direct cursor. */
  private retune(tremorRms: number): void {
    const target = Math.max(0, Math.min(1, (tremorRms - MIN_TREMOR_RMS_PX) / (2 * MIN_TREMOR_RMS_PX)));
    this.presence += 0.5 * (target - this.presence);
    const idleCutoff = 14;
    const cutoff = idleCutoff * Math.pow(this.tuning.cutoffHz / idleCutoff, this.presence);
    const notch = notchCoefficients(this.trackedHz, SAMPLE_RATE, 0.9, this.presence);
    const low = lowpassCoefficients(cutoff, SAMPLE_RATE);
    this.notchX.setCoefficients(notch);
    this.notchY.setCoefficients(notch);
    this.lowX.setCoefficients(low);
    this.lowY.setCoefficients(low);
    this.kalman.setTremor(this.trackedHz, (tremorRms * tremorRms) / 2);
  }
}
