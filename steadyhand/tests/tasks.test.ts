import { describe, expect, it } from 'vitest';
import { SAMPLE_RATE } from '../src/dsp/pipeline';
import { analyseRecording, recordingToCsv, recordingToJson, type SpiralRecording } from '../src/dsp/recording';
import { MAX_THETA, SpiralProgress, SpiralTemplate } from '../src/dsp/spiral';
import { pathLength } from '../src/dsp/metrics';
import { SteadyEngine } from '../src/engine/steadyEngine';
import { TargetTask } from '../src/engine/targetTask';
import { TraceTask } from '../src/engine/traceTask';
import { SpiralTask } from '../src/engine/spiralTask';
import { run, spiralPath, TEMPLATE } from './helpers';

const at = (t: number, raw: [number, number], f: [number, number]) => ({ t, rawX: raw[0], rawY: raw[1], x: f[0], y: f[1] });

describe('spiral geometry', () => {
  it('arc length matches the drawn length', () => {
    const p = TEMPLATE.polyline(20000);
    expect(TEMPLATE.arcLength(MAX_THETA)).toBeCloseTo(pathLength(p.map((q) => q.x), p.map((q) => q.y)), 1);
  });
  it('points on the template have no deviation', () => {
    for (let th = 0.5; th < MAX_THETA; th += 0.37) {
      const n = TEMPLATE.nearest(TEMPLATE.pointAt(th));
      expect(n.theta).toBeCloseTo(th, 6);
      expect(n.deviation).toBeCloseTo(0, 6);
    }
  });
  it('resting near the centre counts as close to the spiral, at any angle', () => {
    for (let a = 0; a < 2 * Math.PI; a += 0.3) {
      const p = { x: 300 + 3 * Math.cos(a), y: 300 + 3 * Math.sin(a) };
      expect(Math.abs(TEMPLATE.nearest(p).deviation)).toBeLessThan(3.001);
    }
  });
  it('progress needs the path to be followed, not skipped', () => {
    const p = new SpiralProgress(TEMPLATE);
    p.update(TEMPLATE.pointAt(MAX_THETA - 0.1));
    expect(p.theta).toBe(0);
    for (let th = 0; th <= MAX_THETA; th += 0.1) p.update(TEMPLATE.pointAt(th));
    expect(p.complete).toBe(true);
  });
  it('progress survives a slip near the centre', () => {
    const p = new SpiralProgress(TEMPLATE);
    for (let th = 2.5; th <= MAX_THETA; th += 0.1) p.update(TEMPLATE.pointAt(th));
    expect(p.complete).toBe(true);
  });
});

function record(amplitudePx: number): SpiralRecording {
  const r = run(spiralPath, { frequencyHz: 5, amplitudePx }, 14);
  return {
    startedAt: new Date(0),
    sampleRate: SAMPLE_RATE,
    template: TEMPLATE,
    progressTheta: MAX_THETA,
    simulated: { frequencyHz: 5, amplitudePx },
    filter: { q: 1, r: 1, cutoffHz: 5 },
    rawX: Float64Array.from(r.raw.x),
    rawY: Float64Array.from(r.raw.y),
    filteredX: Float64Array.from(r.out.x),
    filteredY: Float64Array.from(r.out.y),
  };
}

describe('spiral report', () => {
  const rec = record(20);
  const result = analyseRecording(rec);

  it('recovers the injected tremor and an almost ideal steadied path', () => {
    expect(Math.abs(result.peakHz! - 5)).toBeLessThan(0.15);
    expect(result.band).toBe('parkinsonian');
    expect(result.suppression!).toBeGreaterThan(90);
    expect(result.raw.tortuosity!).toBeGreaterThan(2);
    expect(result.filtered.tortuosity!).toBeLessThan(1.1);
    expect(result.filtered.deviation).toBeLessThan(result.raw.deviation);
  });

  it('exports every sample', () => {
    const rows = recordingToCsv(rec).trim().split('\n');
    expect(rows.length).toBe(rec.rawX.length + 1);
    expect(rows.every((r) => r.split(',').length === 7)).toBe(true);
    const json = JSON.parse(recordingToJson(rec, result));
    expect(json.samples.rawX.length).toBe(rec.rawX.length);
    expect(json.simulatedTremor).toEqual({ frequencyHz: 5, amplitudePx: 20 });
  });
});

describe('click test', () => {
  const target = { x: 0, y: 0, w: 100, h: 40, label: 'a', done: 'b' };
  it('judges one press at both cursors and moves on for both', () => {
    const task = new TargetTask();
    task.setTargets([target, { ...target, x: 200 }]);
    for (let t = 1; t <= 1000; t += 10) task.sample(at(t, [t % 40 < 20 ? 50 : 500, 20], [t < 500 ? 300 : 50, 20]));
    task.press(at(1001, [500, 20], [50, 20]));
    expect(task.active).toBe(1);
    expect(task.score('raw')).toEqual({ presses: 1, hits: 0, settled: 0, meanTimeMs: null });
    expect(task.score('filtered')).toEqual({ presses: 1, hits: 1, settled: 1, meanTimeMs: 500 });
  });
});

describe('line test', () => {
  it('scores a straight path as 1', () => {
    const task = new TraceTask();
    task.begin();
    for (let i = 0; i <= 100; i++) task.sample(at(i, [i * 3, 50 + (i % 2 ? 10 : -10)], [i * 3, 50]));
    task.end(50);
    expect(task.scores!.filtered.tortuosity).toBeCloseTo(1, 6);
    expect(task.scores!.raw.tortuosity!).toBeGreaterThan(5);
    expect(task.scores!.raw.deviation).toBeCloseTo(10, 6);
  });
});

describe('engine', () => {
  it('hides a jump from the filter', () => {
    const e = new SteadyEngine();
    e.setTremor({ preset: 'off', frequencyHz: 5, amplitudePx: 0 });
    e.jumpTo(100, 100);
    let now = 1000;
    for (let i = 0; i < 300; i++) e.advanceTo((now += 16));
    e.jumpTo(700, 400);
    e.advanceTo((now += 16));
    expect(e.current.x).toBeCloseTo(700, 3);
    expect(e.current.y).toBeCloseTo(400, 3);
  });

  it('records a full spiral from pointer events', () => {
    const e = new SteadyEngine();
    const task = new SpiralTask(e);
    const template = new SpiralTemplate({ x: 300, y: 300 }, 230);
    task.setTemplate(template);
    e.onSample((s) => task.sample(s));
    e.jumpTo(300, 300);
    let now = 1000;
    for (let i = 0; i < 300; i++) e.advanceTo((now += 16));
    task.press(e.current);
    expect(task.phase).toBe('tracing');
    // Uneven event spacing, as real devices give.
    const start = now;
    while (task.phase === 'tracing' && now - start < 20000) {
      now += 5 + ((now * 7) % 11);
      const p = template.pointAt(MAX_THETA * Math.sqrt(Math.min(1, (now - start) / 12000)));
      e.move(now, p.x, p.y);
      e.advanceTo(now);
    }
    expect(task.phase).toBe('done');
    const { result } = task.finished!;
    expect(Math.abs(result.peakHz! - 5)).toBeLessThan(0.2);
    expect(result.suppression!).toBeGreaterThan(90);
    expect(result.turns).toBeGreaterThan(2.9);
  });
});
