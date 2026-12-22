import type { Point } from './dispatch';

/** Drift allowed while resting, px. A steadied tremor stays well inside it. */
const REST_PX = 14;
/** Distance to travel before the next click, px. */
const TRAVEL_PX = 32;
/** The ring stays empty for this long, so it does not flash at every pause, s. */
const QUIET_S = 0.3;

/**
 * Decides when a resting pointer should click. Same rules as the Windows app's
 * src/core/dwell.h: one click per rest, and after a click, a press or anything else that
 * calls `cancel`, the pointer must travel before the next one.
 */
export class DwellClicker {
  private time = 0;
  private elapsed = 0;
  private armed = false;
  private rest: Point = { x: 0, y: 0 };
  private aim: unknown = null;

  /** How long to rest before a click, s. Zero turns it off. */
  setTime(seconds: number, cursor: Point): void {
    if (seconds === this.time) return;
    this.time = seconds;
    this.cancel(cursor);
  }

  /** No click until the pointer has travelled away from here. */
  cancel(cursor: Point): void {
    this.armed = false;
    this.rest = { ...cursor };
    this.elapsed = 0;
  }

  /**
   * Call with each new cursor position. Returns true when it is time to click.
   *
   * `aim` is what a click would hit. If the page puts something else under a resting
   * pointer, the time starts again. `clickable` is false over things that cannot be clicked.
   */
  advance(cursor: Point, seconds: number, aim: unknown, clickable: boolean): boolean {
    if (this.time <= 0) return false;
    const drift = Math.hypot(cursor.x - this.rest.x, cursor.y - this.rest.y);
    if (drift > (this.armed ? REST_PX : TRAVEL_PX)) {
      this.armed = true;
      this.rest = { ...cursor };
      this.elapsed = 0;
      this.aim = aim;
      return false;
    }
    if (!this.armed) return false;
    if (aim !== this.aim || !clickable) {
      this.aim = aim;
      this.elapsed = 0;
      return false;
    }
    this.elapsed += seconds;
    if (this.elapsed < this.time) return false;
    this.cancel(cursor);
    return true;
  }

  /** True while a rest is being timed. */
  get pending(): boolean {
    return this.time > 0 && this.armed;
  }

  /** How full to draw the ring, 0 to 1. */
  get progress(): number {
    return this.pending && this.elapsed > QUIET_S ? (this.elapsed - QUIET_S) / (this.time - QUIET_S) : 0;
  }
}
