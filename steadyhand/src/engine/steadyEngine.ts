import { DEFAULT_STEADINESS, SAMPLE_RATE, TremorPipeline, tuningFor, type Analysis, type FilterTuning } from '../dsp/pipeline';
import { TREMOR_PRESETS, TremorSimulator, type TremorSettings } from '../dsp/tremorSimulator';
import { AUTO_CLICK_S, DwellClicker } from './dwellClicker';

/** One processed sample in stage coordinates (CSS px from the stage's top-left corner). */
export interface EngineSample {
  /** ms on the performance.now() clock. */
  t: number;
  rawX: number;
  rawY: number;
  x: number;
  y: number;
}

interface PointerEventSample {
  t: number;
  x: number;
  y: number;
}

const STEP_MS = 1000 / SAMPLE_RATE;
/** After a longer gap (hidden tab, sleep) the clock restarts instead of catching up. */
const MAX_CATCH_UP_MS = 250;
const WARM_UP_S = 5;
const TRAIL = Math.round(SAMPLE_RATE * 1.1);

/**
 * Turns irregular pointer events into one uniform sample stream and runs it through the
 * tremor pipeline. Both panels, both tests and every readout share this single stream.
 *
 * The filter works in its own continuous coordinates. When the pointer jumps (it enters a
 * stage, or a finger lands somewhere new) only `offset` changes, so the jump never looks
 * like movement to the filter.
 */
export class SteadyEngine {
  readonly pipeline: TremorPipeline;
  tremor: TremorSettings;
  tuning: FilterTuning;
  steadiness = DEFAULT_STEADINESS;
  /** Recent samples, newest last. Cleared on a jump. */
  readonly trail: EngineSample[] = [];
  current: EngineSample = { t: 0, rawX: 0, rawY: 0, x: 0, y: 0 };
  /** False until someone moves the pointer over a stage. */
  touched = false;
  autoClick = false;
  /** Times the rest before an auto-click. The stage under the pointer advances it. */
  readonly dwell = new DwellClicker();

  private readonly simulator = new TremorSimulator(SAMPLE_RATE);
  private readonly sampleListeners = new Set<(s: EngineSample) => void>();
  private readonly frameListeners = new Set<() => void>();
  private readonly changeListeners = new Set<() => void>();

  private readonly queue: PointerEventSample[] = [];
  private last: PointerEventSample = { t: 0, x: 0, y: 0 };
  private offsetX = 0;
  private offsetY = 0;
  private clock = 0;
  private raf = 0;
  private version = 0;
  private announced: Analysis | null = null;

  constructor() {
    const p = TREMOR_PRESETS[1];
    this.tremor = { preset: p.id, frequencyHz: p.frequencyHz, amplitudePx: p.amplitudePx };
    this.tuning = tuningFor(this.steadiness);
    this.pipeline = new TremorPipeline(this.tuning);
    this.warmUp();
  }

  /** Runs a few seconds of the stream before the first frame, so the filter opens already locked on. */
  private warmUp(): void {
    const steps = SAMPLE_RATE * WARM_UP_S;
    for (let i = 0; i < steps; i++) this.step(0);
    this.trail.length = 0;
  }

  // Subscriptions -----------------------------------------------------------

  /** Called for every 120 Hz sample, in order. */
  onSample(fn: (s: EngineSample) => void): () => void {
    this.sampleListeners.add(fn);
    return () => this.sampleListeners.delete(fn);
  }

  /** Called once per display frame, for canvas drawing. */
  onFrame(fn: () => void): () => void {
    this.frameListeners.add(fn);
    return () => this.frameListeners.delete(fn);
  }

  /** For useSyncExternalStore: fires about 10 times a second and on every discrete change. */
  subscribe = (fn: () => void): (() => void) => {
    this.changeListeners.add(fn);
    return () => this.changeListeners.delete(fn);
  };

  getVersion = (): number => this.version;

  notify(): void {
    this.version++;
    for (const fn of this.changeListeners) fn();
  }

  // Settings ----------------------------------------------------------------

  setTremor(tremor: TremorSettings): void {
    this.tremor = tremor;
    this.notify();
  }

  setSteadiness(value: number): void {
    this.steadiness = value;
    this.setTuning(tuningFor(value));
  }

  setTuning(tuning: FilterTuning): void {
    this.tuning = tuning;
    this.pipeline.setTuning(tuning);
    this.notify();
  }

  setAutoClick(on: boolean): void {
    this.autoClick = on;
    this.dwell.setTime(on ? AUTO_CLICK_S : 0, this.current);
    this.notify();
  }

  // Input -------------------------------------------------------------------

  /** Records a pointer position. Older or duplicate timestamps are dropped. */
  move(t: number, x: number, y: number): void {
    const newest = this.queue.length ? this.queue[this.queue.length - 1] : this.last;
    if (t <= newest.t) return;
    this.queue.push({ t, x, y });
    this.touched = true;
  }

  /** Moves the hand to a new place without the filter seeing a movement. */
  jumpTo(x: number, y: number): void {
    if (this.queue.length) this.last = this.queue[this.queue.length - 1];
    this.queue.length = 0;
    this.offsetX += x - this.last.x;
    this.offsetY += y - this.last.y;
    const dx = x - this.last.x;
    const dy = y - this.last.y;
    this.last = { t: this.last.t, x, y };
    const c = this.current;
    this.current = { t: c.t, rawX: c.rawX + dx, rawY: c.rawY + dy, x: c.x + dx, y: c.y + dy };
    this.trail.length = 0;
  }

  // Clock -------------------------------------------------------------------

  start(): () => void {
    const frame = () => {
      this.advanceTo(performance.now());
      for (const fn of this.frameListeners) fn();
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(this.raf);
  }

  /** Runs every 120 Hz step that is due up to `now`. */
  advanceTo(now: number): void {
    if (this.clock === 0 || now - this.clock > MAX_CATCH_UP_MS) this.clock = now - STEP_MS;
    while (this.clock + STEP_MS <= now) {
      this.clock += STEP_MS;
      this.step(this.clock);
    }
    const analysis = this.pipeline.analysis;
    if (analysis !== this.announced) {
      this.announced = analysis;
      this.notify();
    }
  }

  private step(t: number): void {
    const hand = this.handAt(t);
    const shake = this.simulator.next(this.tremor);
    const rawX = hand.x + shake.x;
    const rawY = hand.y + shake.y;
    const out = this.pipeline.process(rawX - this.offsetX, rawY - this.offsetY);
    const sample: EngineSample = { t, rawX, rawY, x: out.x + this.offsetX, y: out.y + this.offsetY };
    this.current = sample;
    this.trail.push(sample);
    if (this.trail.length > TRAIL) this.trail.shift();
    for (const fn of this.sampleListeners) fn(sample);
  }

  /** Pointer position at time t: linear between events, held after the last one. */
  private handAt(t: number): { x: number; y: number } {
    while (this.queue.length && this.queue[0].t <= t) this.last = this.queue.shift()!;
    const next = this.queue[0];
    if (!next) return this.last;
    // Do not smear a move across a rest: start the ramp at most 50 ms before the event.
    const from = Math.max(this.last.t, next.t - 50);
    const u = Math.max(0, Math.min(1, (t - from) / (next.t - from)));
    return { x: this.last.x + u * (next.x - this.last.x), y: this.last.y + u * (next.y - this.last.y) };
  }
}
