import { pathLength, tortuosity } from '../dsp/metrics';
import type { EngineSample } from './steadyEngine';
import type { Side } from './targetTask';

export interface TraceScore {
  tortuosity: number | null;
  /** RMS vertical distance from the guide line, px. */
  deviation: number;
}

const MIN_SPAN_PX = 60;

/** Line test: press, follow the horizontal guide, release. Both cursors draw at once. */
export class TraceTask {
  drawing = false;
  readonly paths: Record<Side, { x: number[]; y: number[] }> = { raw: { x: [], y: [] }, filtered: { x: [], y: [] } };
  scores: Record<Side, TraceScore> | null = null;

  begin(): void {
    this.reset();
    this.drawing = true;
  }

  reset(): void {
    this.drawing = false;
    this.scores = null;
    this.paths.raw = { x: [], y: [] };
    this.paths.filtered = { x: [], y: [] };
  }

  sample(s: EngineSample): void {
    if (!this.drawing) return;
    this.paths.raw.x.push(s.rawX);
    this.paths.raw.y.push(s.rawY);
    this.paths.filtered.x.push(s.x);
    this.paths.filtered.y.push(s.y);
  }

  end(guideY: number): void {
    if (!this.drawing) return;
    this.drawing = false;
    const f = this.paths.filtered.x;
    let min = Infinity;
    let max = -Infinity;
    for (const x of f) {
      min = Math.min(min, x);
      max = Math.max(max, x);
    }
    // The straight-line distance covered is the ideal length for both paths.
    const span = max - min;
    if (!(span >= MIN_SPAN_PX)) {
      this.reset();
      return;
    }
    const score = (side: Side): TraceScore => {
      const p = this.paths[side];
      const sum = p.y.reduce((a, y) => a + (y - guideY) ** 2, 0);
      return { tortuosity: tortuosity(pathLength(p.x, p.y), span), deviation: Math.sqrt(sum / p.y.length) };
    };
    this.scores = { raw: score('raw'), filtered: score('filtered') };
  }
}
