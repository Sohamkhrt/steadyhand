import { describe, expect, it } from 'vitest';
import { SAMPLE_RATE } from '../src/dsp/pipeline';
import { DwellClicker } from '../src/engine/dwellClicker';
import { SteadyEngine } from '../src/engine/steadyEngine';
import { TargetTask } from '../src/engine/targetTask';

function rest(d: DwellClicker, x: number, y: number, seconds: number): number {
  let clicks = 0;
  for (let i = 0; i < Math.round(seconds * SAMPLE_RATE); i++) clicks += Number(d.advance({ x, y }, 1 / SAMPLE_RATE));
  return clicks;
}

function clicker(): DwellClicker {
  const d = new DwellClicker();
  d.setTime(2, { x: 500, y: 400 });
  return d;
}

describe('auto-click timing', () => {
  it('is off until a time is set', () => {
    const d = new DwellClicker();
    expect(rest(d, 500, 400, 5) + rest(d, 700, 400, 5)).toBe(0);
  });
  it('does not click where the cursor already was when switched on', () => {
    expect(rest(clicker(), 500, 400, 5)).toBe(0);
  });
  it('fills the ring, then clicks once per rest', () => {
    const d = clicker();
    expect(rest(d, 600, 400, 0.25)).toBe(0);
    expect(d.progress).toBe(0);
    expect(rest(d, 600, 400, 1.65)).toBe(0);
    expect(d.progress).toBeGreaterThan(0.9);
    expect(rest(d, 600, 400, 0.2)).toBe(1);
    expect(d.progress).toBe(0);
    expect(rest(d, 600, 400, 20)).toBe(0);
    expect(rest(d, 620, 400, 5)).toBe(0);
    expect(rest(d, 700, 400, 2.1)).toBe(1);
  });
  it('starts again when the cursor moves away, and stops when cancelled', () => {
    const d = clicker();
    rest(d, 600, 400, 1.8);
    expect(rest(d, 620, 400, 1.8)).toBe(0);
    d.cancel({ x: 620, y: 400 });
    expect(d.progress).toBe(0);
    expect(rest(d, 620, 400, 5)).toBe(0);
  });
  it('never clicks while the cursor keeps moving slowly', () => {
    const d = clicker();
    let clicks = 0;
    for (let i = 0; i < 1200; i++) clicks += Number(d.advance({ x: 600 + i * 0.5, y: 400 }, 1 / SAMPLE_RATE));
    expect(clicks).toBe(0);
  });
});

describe('auto-click in the click test', () => {
  // Drives the real engine: a hand with the Severe preset reaches a button and rests on it.
  function clickRests(aimX: number, rounds: number) {
    const engine = new SteadyEngine();
    engine.setTremor({ preset: 'custom', frequencyHz: 6.5, amplitudePx: 48 });
    engine.setAutoClick(true);
    const task = new TargetTask();
    const button = (x: number) => ({ label: '', done: '', x: x - 50, y: 186, w: 100, h: 28 });
    task.setTargets([button(400), button(100)]);
    let presses = 0;
    engine.onSample((s) => {
      if (engine.dwell.advance(s, 1 / SAMPLE_RATE)) {
        presses++;
        task.press(s);
      }
    });
    let t = 1000;
    let x = 100;
    engine.jumpTo(x, 200);
    engine.advanceTo(t);
    for (let k = 0; k < rounds; k++) {
      const from = x;
      const to = (k % 2 ? 100 : 400) + aimX;
      for (let i = 0; i <= 400; i++) {
        t += 10;
        const u = Math.min(1, i / 70);
        x = from + (to - from) * u ** 3 * (10 - 15 * u + 6 * u * u);
        engine.move(t, x, 200);
        engine.advanceTo(t);
      }
    }
    return { presses, raw: task.score('raw'), filtered: task.score('filtered') };
  }

  it('clicks once per rest despite a severe tremor, and judges both cursors on that click', () => {
    const r = clickRests(0, 12);
    expect(r.presses).toBe(12);
    expect(r.raw.presses).toBe(12);
    expect(r.filtered.presses).toBe(12);
    expect(r.filtered.hits).toBe(12);
    expect(r.raw.hits).toBeLessThan(12);
  });
  it('clicks beside a button too, so the steadied side can miss', () => {
    const r = clickRests(90, 6);
    expect(r.presses).toBe(6);
    expect(r.filtered.hits).toBe(0);
  });
});
