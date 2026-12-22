import { SAMPLE_RATE } from '../dsp/pipeline';
import { analyseRecording, type SpiralRecording, type SpiralResult } from '../dsp/recording';
import { SpiralProgress, SpiralTemplate } from '../dsp/spiral';
import type { EngineSample, SteadyEngine } from './steadyEngine';

export type SpiralPhase = 'ready' | 'tracing' | 'done' | 'off-start' | 'too-short';

/** A press released this quickly is a click-to-start, so the trace continues without holding. */
const CLICK_MS = 300;
const MIN_TURNS = 1;
const MIN_SECONDS = 2.2;

export interface FinishedSpiral {
  recording: SpiralRecording;
  result: SpiralResult;
}

/** Records one spiral, then scores it. Works by dragging, or by clicking to start and to stop. */
export class SpiralTask {
  phase: SpiralPhase = 'ready';
  finished: FinishedSpiral | null = null;
  template = new SpiralTemplate({ x: 0, y: 0 }, 1);
  rawX: number[] = [];
  rawY: number[] = [];
  x: number[] = [];
  y: number[] = [];

  private progress = new SpiralProgress(this.template);
  private startedAt = new Date();
  private pressedAt = 0;
  private startAtPress = false;

  constructor(private readonly engine: SteadyEngine) {}

  get startRadius(): number {
    return Math.max(28, this.template.radius * 0.14);
  }

  get turns(): number {
    return this.progress.theta / (2 * Math.PI);
  }

  /** Moves the test to a resized stage. A finished trace is redrawn to scale; an unfinished one is dropped. */
  setTemplate(template: SpiralTemplate): void {
    const old = this.template;
    this.template = template;
    if (this.phase !== 'done') {
      this.reset();
      return;
    }
    const k = template.radius / old.radius;
    const toX = (x: number) => template.center.x + (x - old.center.x) * k;
    const toY = (y: number) => template.center.y + (y - old.center.y) * k;
    this.rawX = this.rawX.map(toX);
    this.rawY = this.rawY.map(toY);
    this.x = this.x.map(toX);
    this.y = this.y.map(toY);
  }

  reset(): void {
    this.clear();
    this.phase = 'ready';
    this.finished = null;
  }

  press(s: EngineSample): void {
    this.pressedAt = s.t;
    this.startAtPress = false;
    if (this.phase === 'tracing') {
      this.finish();
      return;
    }
    const { center } = this.template;
    if (Math.hypot(s.x - center.x, s.y - center.y) > this.startRadius) {
      if (this.phase !== 'done') this.phase = 'off-start';
      return;
    }
    this.clear();
    this.finished = null;
    this.startedAt = new Date();
    this.startAtPress = true;
    this.phase = 'tracing';
  }

  release(t: number, pointerType: string): void {
    if (this.phase !== 'tracing') return;
    const clicked = this.startAtPress && t - this.pressedAt < CLICK_MS && pointerType !== 'touch';
    if (!clicked) this.finish();
  }

  sample(s: EngineSample): void {
    if (this.phase !== 'tracing') return;
    this.rawX.push(s.rawX);
    this.rawY.push(s.rawY);
    this.x.push(s.x);
    this.y.push(s.y);
    this.progress.update(s);
    if (this.progress.complete) {
      this.finish();
      this.engine.notify();
    }
  }

  private clear(): void {
    this.rawX = [];
    this.rawY = [];
    this.x = [];
    this.y = [];
    this.progress = new SpiralProgress(this.template);
  }

  private finish(): void {
    if (this.turns < MIN_TURNS || this.x.length < MIN_SECONDS * SAMPLE_RATE) {
      this.phase = 'too-short';
      return;
    }
    const { tremor, tuning } = this.engine;
    const recording: SpiralRecording = {
      startedAt: this.startedAt,
      sampleRate: SAMPLE_RATE,
      template: this.template,
      progressTheta: this.progress.theta,
      simulated: tremor.amplitudePx > 0 ? { frequencyHz: tremor.frequencyHz, amplitudePx: tremor.amplitudePx } : null,
      filter: { ...tuning },
      rawX: Float64Array.from(this.rawX),
      rawY: Float64Array.from(this.rawY),
      filteredX: Float64Array.from(this.x),
      filteredY: Float64Array.from(this.y),
    };
    this.finished = { recording, result: analyseRecording(recording) };
    this.phase = 'done';
  }
}
