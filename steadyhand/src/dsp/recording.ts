import type { Spectrum } from './fft';
import { averagedSpectrum, classifyTremor, pathLength, readingFromSpectra, tortuosity, type TremorBand, type TremorReading } from './metrics';
import { SpiralTemplate } from './spiral';

/** One traced spiral. Arrays share an index; samples are evenly spaced. */
export interface SpiralRecording {
  startedAt: Date;
  sampleRate: number;
  template: SpiralTemplate;
  /** Angle reached along the template, radians. */
  progressTheta: number;
  /** Injected tremor, or null when the trace is the hand alone. */
  simulated: { frequencyHz: number; amplitudePx: number } | null;
  filter: { q: number; r: number; cutoffHz: number };
  rawX: Float64Array;
  rawY: Float64Array;
  filteredX: Float64Array;
  filteredY: Float64Array;
}

export interface PathScore {
  /** Traced length divided by template length. 1 is ideal. */
  tortuosity: number | null;
  /** RMS radial distance from the template, px. */
  deviation: number;
}

export interface SpiralResult extends TremorReading {
  band: TremorBand;
  /** Jitter reduction in decibels, or null when there was no jitter to reduce. */
  suppressionDb: number | null;
  durationS: number;
  turns: number;
  raw: PathScore;
  filtered: PathScore;
  spectrum: Spectrum;
}

function scorePath(x: Float64Array, y: Float64Array, template: SpiralTemplate, idealLength: number): PathScore {
  let sum = 0;
  for (let i = 0; i < x.length; i++) {
    const { deviation } = template.nearest({ x: x[i], y: y[i] });
    sum += deviation * deviation;
  }
  return {
    tortuosity: tortuosity(pathLength(x, y), idealLength),
    deviation: x.length ? Math.sqrt(sum / x.length) : 0,
  };
}

export function analyseRecording(rec: SpiralRecording): SpiralResult {
  const n = rec.rawX.length;
  const rx = new Float64Array(n);
  const ry = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    rx[i] = rec.rawX[i] - rec.filteredX[i];
    ry[i] = rec.rawY[i] - rec.filteredY[i];
  }
  const spectrum = averagedSpectrum({ x: rx, y: ry }, rec.sampleRate);
  const reading = readingFromSpectra(
    averagedSpectrum({ x: rec.rawX, y: rec.rawY }, rec.sampleRate),
    averagedSpectrum({ x: rec.filteredX, y: rec.filteredY }, rec.sampleRate),
    spectrum,
  );
  const ideal = rec.template.arcLength(rec.progressTheta);
  return {
    ...reading,
    band: classifyTremor(reading.peakHz),
    suppressionDb:
      reading.suppression !== null && reading.filteredJitter > 0
        ? 20 * Math.log10(reading.rawJitter / reading.filteredJitter)
        : null,
    durationS: n / rec.sampleRate,
    turns: rec.progressTheta / (2 * Math.PI),
    raw: scorePath(rec.rawX, rec.rawY, rec.template, ideal),
    filtered: scorePath(rec.filteredX, rec.filteredY, rec.template, ideal),
    spectrum,
  };
}

export function recordingToCsv(rec: SpiralRecording): string {
  const lines = ['time_ms,raw_x_px,raw_y_px,filtered_x_px,filtered_y_px,tremor_x_px,tremor_y_px'];
  for (let i = 0; i < rec.rawX.length; i++) {
    const values = [
      rec.rawX[i],
      rec.rawY[i],
      rec.filteredX[i],
      rec.filteredY[i],
      rec.rawX[i] - rec.filteredX[i],
      rec.rawY[i] - rec.filteredY[i],
    ];
    lines.push([((i * 1000) / rec.sampleRate).toFixed(2), ...values.map((v) => v.toFixed(3))].join(','));
  }
  return lines.join('\n') + '\n';
}

export function recordingToJson(rec: SpiralRecording, result: SpiralResult): string {
  const round = (a: Float64Array) => Array.from(a, (v) => Math.round(v * 1000) / 1000);
  const { spectrum, ...metrics } = result;
  return JSON.stringify(
    {
      app: 'SteadyHand',
      notice: 'Assistive measurement, not a medical diagnosis.',
      startedAt: rec.startedAt.toISOString(),
      sampleRateHz: rec.sampleRate,
      simulatedTremor: rec.simulated,
      filter: rec.filter,
      template: { turns: 3, centerPx: rec.template.center, radiusPx: rec.template.radius },
      metrics,
      spectrum: { binHz: spectrum.binHz, powerPx2: Array.from(spectrum.power.subarray(0, Math.ceil(15 / spectrum.binHz))) },
      samples: {
        rawX: round(rec.rawX),
        rawY: round(rec.rawY),
        filteredX: round(rec.filteredX),
        filteredY: round(rec.filteredY),
      },
    },
    null,
    1,
  );
}
