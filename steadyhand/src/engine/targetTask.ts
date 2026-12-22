import type { EngineSample } from './steadyEngine';

export type Side = 'raw' | 'filtered';
export const SIDES: readonly Side[] = ['raw', 'filtered'];

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Target extends Rect {
  label: string;
  done: string;
}

export interface SideScore {
  presses: number;
  hits: number;
  /** Mean time from a target lighting up to the cursor settling on it, ms. */
  meanTimeMs: number | null;
  /** Rounds in which the cursor settled on the target before the press. */
  settled: number;
}

export interface PressMark {
  t: number;
  target: number;
  hit: boolean;
  x: number;
  y: number;
}

/** A cursor counts as on target once it has stayed inside this long. */
export const SETTLE_MS = 300;

class SideTracker {
  presses = 0;
  hits = 0;
  private times: number[] = [];
  private enteredAt: number | null = null;
  private settledAfter: number | null = null;

  track(t: number, inside: boolean, litAt: number): void {
    if (this.settledAfter !== null) return;
    if (!inside) this.enteredAt = null;
    else {
      this.enteredAt ??= t;
      if (t - this.enteredAt >= SETTLE_MS) this.settledAfter = this.enteredAt - litAt;
    }
  }

  press(hit: boolean): void {
    this.presses++;
    if (hit) this.hits++;
    if (this.settledAfter !== null) this.times.push(this.settledAfter);
    this.enteredAt = null;
    this.settledAfter = null;
  }

  get score(): SideScore {
    const n = this.times.length;
    return {
      presses: this.presses,
      hits: this.hits,
      settled: n,
      meanTimeMs: n ? this.times.reduce((a, b) => a + b, 0) / n : null,
    };
  }
}

const contains = (r: Rect, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/**
 * Click test. Each press is judged twice, at the raw cursor and at the steadied cursor,
 * and the next target lights up after every press, hit or miss. Neither side gets a retry
 * the other does not, so the two accuracy figures are directly comparable.
 */
export class TargetTask {
  active = 0;
  readonly marks: Record<Side, PressMark | null> = { raw: null, filtered: null };
  private targets: Target[] = [];
  private litAt: number | null = null;
  private trackers: Record<Side, SideTracker> = { raw: new SideTracker(), filtered: new SideTracker() };

  setTargets(targets: Target[]): void {
    this.targets = targets;
  }

  score(side: Side): SideScore {
    return this.trackers[side].score;
  }

  reset(): void {
    this.active = 0;
    this.litAt = null;
    this.marks.raw = this.marks.filtered = null;
    this.trackers = { raw: new SideTracker(), filtered: new SideTracker() };
  }

  sample(s: EngineSample): void {
    const target = this.targets[this.active];
    if (!target) return;
    this.litAt ??= s.t;
    this.trackers.raw.track(s.t, contains(target, s.rawX, s.rawY), this.litAt);
    this.trackers.filtered.track(s.t, contains(target, s.x, s.y), this.litAt);
  }

  press(s: EngineSample): void {
    const target = this.targets[this.active];
    if (!target) return;
    for (const side of SIDES) {
      const x = side === 'raw' ? s.rawX : s.x;
      const y = side === 'raw' ? s.rawY : s.y;
      const hit = contains(target, x, y);
      this.trackers[side].press(hit);
      this.marks[side] = { t: s.t, target: this.active, hit, x, y };
    }
    this.active = (this.active + 1) % this.targets.length;
    this.litAt = s.t;
  }
}
