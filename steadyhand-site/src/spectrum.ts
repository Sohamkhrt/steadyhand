import { color, font, prepare } from './canvas';
import type { Spectrum } from './core/dsp/fft';
import { TREMOR_BAND } from './core/dsp/metrics';
import type { Analysis } from './core/dsp/pipeline';

const MAX_HZ = 15;

/** Live chart of the removed signal and the tremor left behind, with the readings beside it. */
export class SpectrumChart {
  private readonly canvas = document.querySelector<HTMLCanvasElement>('#spectrum-canvas')!;
  private readonly hz = document.querySelector<HTMLElement>('#read-hz')!;
  private readonly px = document.querySelector<HTMLElement>('#read-px')!;
  private readonly cut = document.querySelector<HTMLElement>('#read-cut')!;
  private ceiling = 4;

  draw(a: Analysis | null): void {
    if (!a) return;
    const { ctx, w, h } = prepare(this.canvas);
    const top = 34;
    const bottom = h - 26;
    const xAt = (f: number) => (f / MAX_HZ) * w;

    let max = 0;
    for (let k = 0; k * a.spectrum.binHz <= MAX_HZ; k++) max = Math.max(max, a.spectrum.power[k]);
    const goal = Math.max(0.4, max * 1.2);
    this.ceiling += (goal > this.ceiling ? 0.2 : 0.04) * (goal - this.ceiling);
    // Square root of power, so height follows the size of the shake.
    const yAt = (power: number) => bottom - Math.min(1, Math.sqrt(power / this.ceiling)) * (bottom - top);

    ctx.fillStyle = color.band;
    ctx.fillRect(xAt(TREMOR_BAND.low), 0, xAt(TREMOR_BAND.high) - xAt(TREMOR_BAND.low), bottom);
    ctx.font = `15px ${font}`;
    ctx.fillStyle = color.muted;
    ctx.textAlign = 'right';
    ctx.fillText('Tremor, 4–12 Hz', xAt(TREMOR_BAND.high) - 10, 22);
    ctx.textAlign = 'center';
    for (const f of [2, 4, 6, 8, 10, 12]) ctx.fillText(String(f), xAt(f), h - 5);
    ctx.textAlign = 'right';
    ctx.fillText('14 Hz', xAt(14) + 14, h - 5);

    const trace = (s: Spectrum, fromHz: number, stroke: string, fill: boolean) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(xAt(fromHz), 0, w, bottom);
      ctx.clip();
      ctx.beginPath();
      for (let k = 0; k * s.binHz <= MAX_HZ + s.binHz; k++) ctx.lineTo(xAt(k * s.binHz), yAt(s.power[k]));
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 3;
      ctx.stroke();
      if (fill) {
        ctx.lineTo(w, bottom);
        ctx.lineTo(0, bottom);
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = stroke;
        ctx.fill();
      }
      ctx.restore();
    };
    trace(a.spectrum, 0, color.raw, true);
    // Below 4 Hz the steadied path is movement the person meant.
    trace(a.remaining, TREMOR_BAND.low, color.steady, false);
    ctx.fillStyle = color.line;
    ctx.fillRect(0, bottom, w, 1);

    const found = a.peakHz !== null;
    this.hz.textContent = found ? `${a.peakHz!.toFixed(1)} Hz` : 'None found';
    this.px.textContent = found ? `${a.tremorRms.toFixed(0)} px` : '0 px';
    this.cut.textContent = found && a.suppression !== null ? `${a.suppression.toFixed(0)}%` : 'Nothing to remove';
  }
}
