import { describe, expect, it } from 'vitest';
import { classifyTremor } from '../src/dsp/metrics';
import { SAMPLE_RATE, TremorPipeline, tuningFor } from '../src/dsp/pipeline';
import { AMPLITUDE_RANGE, FREQUENCY_RANGE, TREMOR_PRESETS, TremorSimulator } from '../src/dsp/tremorSimulator';
import { mean, reachPath, restPath, run, spiralPath } from './helpers';

const shaking = TREMOR_PRESETS.filter((p) => p.amplitudePx > 0);

describe.each(shaking)('$label preset', (preset) => {
  it.each([
    ['spiral', spiralPath, 2],
    ['quick reaches', reachPath, 6],
  ] as const)('is separated from a %s', (_name, path, maxError) => {
    const r = run(path, preset);
    const peaks = r.analyses.map((a) => a.peakHz);
    expect(peaks.every((p) => p !== null)).toBe(true);
    expect(Math.abs(mean(peaks as number[]) - preset.frequencyHz)).toBeLessThan(0.15);
    // Measured size agrees with the size that was injected.
    expect(Math.abs(mean(r.analyses.map((a) => a.tremorRms)) / r.injectedRms - 1)).toBeLessThan(0.06);
    expect(mean(r.analyses.map((a) => a.suppression!))).toBeGreaterThan(90);
    // The steadied cursor follows the true hand, closely and soon.
    expect(r.errorPx).toBeLessThan(maxError);
    expect(r.lagMs).toBeLessThan(90);
  });
});

describe('steady hand', () => {
  it.each([
    ['spiral', spiralPath],
    ['quick reaches', reachPath],
    ['rest', restPath],
  ] as const)('%s: no tremor reported and the cursor stays direct', (_name, path) => {
    const r = run(path, { frequencyHz: 5, amplitudePx: 0 });
    expect(r.analyses.every((a) => a.peakHz === null)).toBe(true);
    expect(r.lagMs).toBeLessThan(25);
    expect(r.errorPx).toBeLessThan(1.5);
  });
});

it('tracks across the whole frequency slider', () => {
  for (let hz = FREQUENCY_RANGE.min; hz <= FREQUENCY_RANGE.max; hz++) {
    const r = run(spiralPath, { frequencyHz: hz, amplitudePx: 25 });
    expect(Math.abs(mean(r.analyses.map((a) => a.peakHz ?? 0)) - hz), `${hz} Hz`).toBeLessThan(0.2);
  }
});

it('stays stable at every extreme of the controls', () => {
  for (const steadiness of [0, 100]) {
    for (const frequencyHz of [FREQUENCY_RANGE.min, FREQUENCY_RANGE.max]) {
      const r = run(reachPath, { frequencyHz, amplitudePx: AMPLITUDE_RANGE.max }, 14, steadiness);
      expect(r.errorPx, `${steadiness}/${frequencyHz}`).toBeLessThan(35);
    }
  }
  for (const [q, rr] of [
    [300, 0.1],
    [300, 100],
    [20000, 0.1],
    [20000, 100],
  ]) {
    const p = new TremorPipeline({ q, r: rr, cutoffHz: 6 });
    const sim = new TremorSimulator(SAMPLE_RATE);
    for (let i = 0; i < 3000; i++) {
      const h = reachPath(i / SAMPLE_RATE);
      const s = sim.next({ preset: 'custom', frequencyHz: 5, amplitudePx: 24 });
      const o = p.process(h.x + s.x, h.y + s.y);
      expect(Math.abs(o.x) + Math.abs(o.y)).toBeLessThan(1500);
    }
  }
});

it('re-locks within 3 seconds when the tremor changes', () => {
  const p = new TremorPipeline(tuningFor(40));
  const sim = new TremorSimulator(SAMPLE_RATE);
  for (let i = 0; i < SAMPLE_RATE * 9; i++) {
    const hz = i < SAMPLE_RATE * 6 ? 5 : 9;
    const s = sim.next({ preset: 'custom', frequencyHz: hz, amplitudePx: 20 });
    p.process(400 + s.x, 300 + s.y);
  }
  expect(Math.abs(p.analysis!.trackedHz - 9)).toBeLessThan(0.5);
  expect(p.analysis!.suppression!).toBeGreaterThan(90);
});

it('is deterministic', () => {
  const a = run(spiralPath, shaking[0], 6);
  const b = run(spiralPath, shaking[0], 6);
  expect(a.out).toEqual(b.out);
});

it('names the band', () => {
  expect([null, 3.5, 4, 5.9, 6, 11].map(classifyTremor)).toEqual([
    'none',
    'below',
    'parkinsonian',
    'parkinsonian',
    'essential',
    'essential',
  ]);
});
