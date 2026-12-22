import { SAMPLE_RATE, TremorPipeline, tuningFor, type Analysis } from '../src/dsp/pipeline';
import { SpiralTemplate, MAX_THETA } from '../src/dsp/spiral';
import { TremorSimulator, type TremorSettings } from '../src/dsp/tremorSimulator';

type Path = (t: number) => { x: number; y: number };

export const TEMPLATE = new SpiralTemplate({ x: 300, y: 300 }, 230);

/** A 14-second spiral at steady line speed. */
export const spiralPath: Path = (t) => TEMPLATE.pointAt(MAX_THETA * Math.sqrt(Math.min(1, t / 14)));

const STOPS = [
  [100, 100],
  [450, 120],
  [250, 300],
  [500, 350],
  [120, 250],
];

/** Quick point-to-point reaches: 0.7 s minimum-jerk moves with 1.1 s rests. */
export const reachPath: Path = (t) => {
  const k = Math.floor(t / 1.8);
  const u = Math.min(1, (t - k * 1.8) / 0.7);
  const m = u ** 3 * (10 - 15 * u + 6 * u * u);
  const [ax, ay] = STOPS[k % 5];
  const [bx, by] = STOPS[(k + 1) % 5];
  return { x: ax + (bx - ax) * m, y: ay + (by - ay) * m };
};

export const restPath: Path = () => ({ x: 640, y: 360 });

export interface Run {
  hand: { x: number[]; y: number[] };
  raw: { x: number[]; y: number[] };
  out: { x: number[]; y: number[] };
  analyses: Analysis[];
  injectedRms: number;
  /** Delay that best aligns the output with the true hand path, ms. */
  lagMs: number;
  /** RMS distance from the true hand path after removing that delay, px. */
  errorPx: number;
}

/** Runs a known hand path plus known tremor through the real pipeline. Scores skip the first 3 s. */
export function run(path: Path, tremor: Omit<TremorSettings, 'preset'>, seconds = 14, steadiness = 40): Run {
  const pipeline = new TremorPipeline(tuningFor(steadiness));
  const simulator = new TremorSimulator(SAMPLE_RATE);
  const r: Run = {
    hand: { x: [], y: [] },
    raw: { x: [], y: [] },
    out: { x: [], y: [] },
    analyses: [],
    injectedRms: 0,
    lagMs: 0,
    errorPx: 0,
  };
  const n = seconds * SAMPLE_RATE;
  const from = 3 * SAMPLE_RATE;
  let seen: Analysis | null = null;
  for (let i = 0; i < n; i++) {
    const h = path(i / SAMPLE_RATE);
    const s = simulator.next({ preset: 'custom', ...tremor });
    const o = pipeline.process(h.x + s.x, h.y + s.y);
    r.hand.x.push(h.x);
    r.hand.y.push(h.y);
    r.raw.x.push(h.x + s.x);
    r.raw.y.push(h.y + s.y);
    r.out.x.push(o.x);
    r.out.y.push(o.y);
    if (i >= from) {
      r.injectedRms += s.x ** 2 + s.y ** 2;
      if (pipeline.analysis && pipeline.analysis !== seen) r.analyses.push((seen = pipeline.analysis));
    }
  }
  r.injectedRms = Math.sqrt(r.injectedRms / (n - from));
  r.errorPx = Infinity;
  for (let lag = 0; lag < 40; lag++) {
    let e = 0;
    for (let i = from; i < n; i++) e += (r.out.x[i] - r.hand.x[i - lag]) ** 2 + (r.out.y[i] - r.hand.y[i - lag]) ** 2;
    e = Math.sqrt(e / (n - from));
    if (e < r.errorPx) {
      r.errorPx = e;
      r.lagMs = (lag * 1000) / SAMPLE_RATE;
    }
  }
  return r;
}

export const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
