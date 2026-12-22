import { useCallback, useRef } from 'react';
import type { Spectrum } from '../dsp/fft';
import { TREMOR_BAND } from '../dsp/metrics';
import type { SteadyEngine } from '../engine/steadyEngine';
import { Canvas } from './Canvas';
import type { Palette } from './theme';

const MAX_HZ = 15;
const TICKS = [0, 2, 4, 6, 8, 10, 12, 14];

export interface SpectrumDrawing {
  removed: Spectrum;
  remaining?: Spectrum;
  peakHz: number | null;
  /** Power at the top of the axis. */
  ceiling: number;
}

export function maxPower(s: Spectrum): number {
  let max = 0;
  for (let k = 0; k * s.binHz <= MAX_HZ; k++) max = Math.max(max, s.power[k]);
  return max;
}

export function drawSpectrum(ctx: CanvasRenderingContext2D, w: number, h: number, d: SpectrumDrawing, c: Palette): void {
  const top = 26;
  const bottom = h - 22;
  const left = 8;
  const right = w - 8;
  const xAt = (f: number) => left + (f / MAX_HZ) * (right - left);
  // Square root of power: height is proportional to displacement in px.
  const yAt = (p: number) => bottom - Math.min(1, Math.sqrt(p / d.ceiling)) * (bottom - top);

  ctx.font = `13px ${c.font}`;
  ctx.fillStyle = c.band;
  ctx.fillRect(xAt(TREMOR_BAND.low), 0, xAt(TREMOR_BAND.high) - xAt(TREMOR_BAND.low), bottom);
  ctx.fillStyle = c.muted;
  ctx.textAlign = 'right';
  ctx.fillText('Tremor band, 4–12 Hz', xAt(TREMOR_BAND.high) - 7, 16);

  ctx.textAlign = 'center';
  for (const f of TICKS) ctx.fillText(f === 14 ? '14 Hz' : `${f}`, Math.max(xAt(f), left + 4), h - 5);
  ctx.strokeStyle = c.muted;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(left, bottom + 0.5);
  ctx.lineTo(right, bottom + 0.5);
  ctx.stroke();
  ctx.globalAlpha = 1;

  const trace = (s: Spectrum) => {
    ctx.beginPath();
    ctx.moveTo(xAt(0), yAt(s.power[0]));
    for (let k = 1; k * s.binHz <= MAX_HZ; k++) ctx.lineTo(xAt(k * s.binHz), yAt(s.power[k]));
  };

  ctx.save();
  ctx.beginPath();
  ctx.rect(left, 0, right - left, bottom);
  ctx.clip();
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  trace(d.removed);
  ctx.strokeStyle = c.raw;
  ctx.stroke();
  ctx.lineTo(xAt(MAX_HZ), bottom);
  ctx.lineTo(xAt(0), bottom);
  ctx.closePath();
  ctx.globalAlpha = 0.2;
  ctx.fillStyle = c.raw;
  ctx.fill();
  ctx.globalAlpha = 1;
  if (d.remaining) {
    // Below 4 Hz the steadied path is intended movement, not leftover tremor.
    ctx.beginPath();
    ctx.rect(xAt(TREMOR_BAND.low), 0, right, bottom);
    ctx.clip();
    trace(d.remaining);
    ctx.strokeStyle = c.filtered;
    ctx.stroke();
  }
  ctx.restore();

  if (d.peakHz !== null) {
    const x = xAt(d.peakHz);
    const y = yAt(d.removed.power[Math.round(d.peakHz / d.removed.binHz)]);
    ctx.fillStyle = c.ink;
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, 2 * Math.PI);
    ctx.fill();
    ctx.font = `600 15px ${c.font}`;
    ctx.textAlign = 'left';
    const label = `${d.peakHz.toFixed(1)} Hz`;
    const flip = x + 12 + ctx.measureText(label).width > right;
    ctx.textAlign = flip ? 'right' : 'left';
    ctx.fillText(label, x + (flip ? -11 : 11), Math.max(y + 5, 34));
  }
}

/** Live spectrum of the removed signal, with whatever tremor is left in the steadied path. */
export function SpectrumChart({ engine }: { engine: SteadyEngine }) {
  const ceiling = useRef(4);
  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, w: number, h: number, palette: Palette) => {
      const a = engine.pipeline.analysis;
      if (!a) return;
      // The axis eases to the current peak and never magnifies noise below a small floor.
      const target = Math.max(0.4, maxPower(a.spectrum) * 1.25);
      ceiling.current += (target > ceiling.current ? 0.2 : 0.04) * (target - ceiling.current);
      drawSpectrum(ctx, w, h, { removed: a.spectrum, remaining: a.remaining, peakHz: a.peakHz, ceiling: ceiling.current }, palette);
    },
    [engine],
  );
  return <Canvas engine={engine} draw={draw} className="chart" label="Live frequency spectrum of the removed tremor, 0 to 15 hertz" />;
}
