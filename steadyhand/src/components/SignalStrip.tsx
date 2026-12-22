import { useCallback, useRef } from 'react';
import { SAMPLE_RATE } from '../dsp/pipeline';
import type { SteadyEngine } from '../engine/steadyEngine';
import { Canvas } from './Canvas';
import { strokePath } from './drawing';
import type { Palette } from './theme';

const SAMPLES = SAMPLE_RATE * 4;

/** Four seconds of horizontal position: raw under steadied, and the tremor that was split off. */
export function SignalStrip({ engine }: { engine: SteadyEngine }) {
  const range = useRef(60);
  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, w: number, h: number, palette: Palette) => {
      const raw = engine.pipeline.raw.latest(SAMPLES).x;
      const filtered = engine.pipeline.filtered.latest(SAMPLES).x;
      const n = raw.length;
      if (n < 2) return;
      let min = Infinity;
      let max = -Infinity;
      for (let i = 0; i < n; i++) {
        min = Math.min(min, raw[i], filtered[i]);
        max = Math.max(max, raw[i], filtered[i]);
      }
      const mid = (min + max) / 2;
      const target = Math.max(40, max - min);
      range.current += (target > range.current ? 0.3 : 0.05) * (target - range.current);

      const split = h * 0.64;
      const xs = Float64Array.from({ length: n }, (_, i) => w - ((n - 1 - i) / (SAMPLES - 1)) * w);
      const scale = (split - 12) / range.current;
      const place = (v: Float64Array) => v.map((p) => split / 2 + (p - mid) * scale);
      strokePath(ctx, xs, place(raw), palette.raw, 1.75);
      strokePath(ctx, xs, place(filtered), palette.filtered, 2.75);

      ctx.fillStyle = palette.line;
      ctx.fillRect(0, split + 0.5, w, 1);
      const lane = (split + h) / 2;
      const room = (h - split) / 2 - 4;
      let peak = 12;
      for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(raw[i] - filtered[i]));
      strokePath(ctx, xs, raw.map((v, i) => lane + ((v - filtered[i]) / peak) * room), palette.raw, 1.5, 0.85);
    },
    [engine],
  );
  return (
    <Canvas
      engine={engine}
      draw={draw}
      className="chart"
      label="Last four seconds of horizontal movement: raw, steadied, and the removed tremor below"
    />
  );
}
