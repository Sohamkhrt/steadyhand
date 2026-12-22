import type { EngineSample } from '../engine/steadyEngine';
import type { Side } from '../engine/targetTask';
import type { Palette } from './theme';

export function strokePath(
  ctx: CanvasRenderingContext2D,
  x: ArrayLike<number>,
  y: ArrayLike<number>,
  color: string,
  width: number,
  alpha = 1,
): void {
  if (x.length < 2) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x[0], y[0]);
  for (let i = 1; i < x.length; i++) ctx.lineTo(x[i], y[i]);
  ctx.stroke();
  ctx.restore();
}

/** The last second of cursor movement, fading out. */
export function drawTrail(ctx: CanvasRenderingContext2D, trail: readonly EngineSample[], side: Side, palette: Palette): void {
  const n = trail.length;
  const chunks = 12;
  ctx.save();
  ctx.strokeStyle = palette[side];
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let c = 0; c < chunks; c++) {
    const from = Math.floor((c * n) / chunks);
    const to = Math.min(n - 1, Math.floor(((c + 1) * n) / chunks));
    if (to <= from) continue;
    ctx.globalAlpha = 0.65 * ((c + 1) / chunks) ** 1.6;
    ctx.beginPath();
    for (let i = from; i <= to; i++) {
      const s = trail[i];
      if (side === 'raw') ctx.lineTo(s.rawX, s.rawY);
      else ctx.lineTo(s.x, s.y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** Fills around the steadied cursor while it rests, then the auto-click happens. */
export function drawDwellRing(ctx: CanvasRenderingContext2D, x: number, y: number, progress: number, palette: Palette): void {
  if (progress <= 0) return;
  const radius = 22;
  const top = -Math.PI / 2;
  ctx.save();
  // A dark band under the bright arc keeps it visible over a lit button.
  ctx.strokeStyle = palette.cursorEdge;
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = palette.filtered;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(x, y, radius, top, top + 2 * Math.PI * progress);
  ctx.stroke();
  ctx.restore();
}

export function drawCursor(ctx: CanvasRenderingContext2D, x: number, y: number, side: Side, palette: Palette): void {
  ctx.save();
  ctx.translate(x, y);
  if (side === 'filtered' && palette.glow > 0) {
    ctx.shadowColor = palette.filtered;
    ctx.shadowBlur = palette.glow;
  }
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 21);
  ctx.lineTo(5.2, 16.4);
  ctx.lineTo(8.8, 24.4);
  ctx.lineTo(12.6, 22.7);
  ctx.lineTo(9.1, 14.9);
  ctx.lineTo(16, 14.9);
  ctx.closePath();
  ctx.fillStyle = palette[side];
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = palette.cursorEdge;
  ctx.stroke();
  ctx.restore();
}
