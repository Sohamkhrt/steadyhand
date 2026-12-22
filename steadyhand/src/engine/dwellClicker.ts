interface Point {
  x: number;
  y: number;
}

/** How long the steadied cursor must rest before an auto-click, seconds. */
export const AUTO_CLICK_S = 2;
/** Moving further than this from the resting place starts the wait again, px. */
export const REST_PX = 14;
/** After a click or a cancel, the cursor must travel this far before the next wait, px. */
export const TRAVEL_PX = 32;
/** The ring stays hidden this long, so passing pauses do not flash it, seconds. */
const QUIET_S = 0.3;

/**
 * Decides when a resting cursor should click. Same rules as the Windows app's
 * `src/core/dwell.h`: one click per rest, and none until the cursor has travelled.
 */
export class DwellClicker {
  private seconds = 0;
  private rest: Point = { x: 0, y: 0 };
  private elapsed = 0;
  private armed = false;

  /** 0 turns auto-click off. */
  setTime(seconds: number, cursor: Point): void {
    this.seconds = seconds;
    this.cancel(cursor);
  }

  /** Drops the current wait. The cursor must travel before the next one starts. */
  cancel(cursor: Point): void {
    this.rest = { x: cursor.x, y: cursor.y };
    this.elapsed = 0;
    this.armed = false;
  }

  /** Call for every sample. Returns true when it is time to click. */
  advance(cursor: Point, seconds: number): boolean {
    if (this.seconds <= 0) return false;
    if (Math.hypot(cursor.x - this.rest.x, cursor.y - this.rest.y) > (this.armed ? REST_PX : TRAVEL_PX)) {
      this.cancel(cursor);
      this.armed = true;
      return false;
    }
    if (!this.armed) return false;
    this.elapsed += seconds;
    if (this.elapsed < this.seconds) return false;
    this.cancel(cursor);
    return true;
  }

  /** How full the ring is, 0 to 1. */
  get progress(): number {
    return this.armed && this.elapsed > QUIET_S ? Math.min(1, (this.elapsed - QUIET_S) / (this.seconds - QUIET_S)) : 0;
  }
}
