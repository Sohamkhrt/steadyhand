import type { Point } from './core/dsp/spiral';

/** Drift allowed while resting, px. A steadied tremor stays well inside it. */
const REST_PX = 14;
/** Distance to travel before the next click, px. */
const TRAVEL_PX = 32;
/** The ring waits this long, so it does not flash at every pause. */
const QUIET_S = 0.3;

/**
 * Clicks when the pointer rests, with the Windows app's rules (steadyhand-windows/src/core/dwell.h):
 * once per rest, and not again until the pointer has travelled.
 */
export class DwellClicker {
  private rest: Point = { x: 0, y: 0 };
  private elapsed = 0;
  private armed = false;

  constructor(private readonly seconds: number) {}

  /** No click until the pointer has travelled away from here. */
  cancel(at: Point): void {
    this.armed = false;
    this.rest = { x: at.x, y: at.y };
    this.elapsed = 0;
  }

  /** Call with each new position. Time counts only while `counting`. Returns true when it is time to click. */
  advance(at: Point, seconds: number, counting: boolean): boolean {
    if (Math.hypot(at.x - this.rest.x, at.y - this.rest.y) > (this.armed ? REST_PX : TRAVEL_PX)) {
      this.armed = true;
      this.rest = { x: at.x, y: at.y };
      this.elapsed = 0;
      return false;
    }
    if (!this.armed) return false;
    this.elapsed = counting ? this.elapsed + seconds : 0;
    if (this.elapsed < this.seconds) return false;
    this.cancel(at);
    return true;
  }

  /** How full to draw the ring, 0 to 1. */
  get progress(): number {
    return this.armed && this.elapsed > QUIET_S ? (this.elapsed - QUIET_S) / (this.seconds - QUIET_S) : 0;
  }
}
