import type { SteadyEngine } from '../core/engine/steadyEngine';

/** Draws the last second of the hand's path and the steadied path, as the pointer moves. */
export function drawTrace(canvas: HTMLCanvasElement, engine: SteadyEngine, live: boolean): void {
  const ctx = canvas.getContext('2d')!;
  const { clientWidth: w, clientHeight: h } = canvas;
  const dpr = devicePixelRatio;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const { trail } = engine;
  if (!live || trail.length < 2) return;

  const style = getComputedStyle(canvas);
  const box = canvas.getBoundingClientRect();
  const line = (color: string, width: number, x: (i: number) => number, y: (i: number) => number) => {
    ctx.beginPath();
    for (let i = 0; i < trail.length; i++) ctx.lineTo(x(i) - box.left, y(i) - box.top);
    ctx.strokeStyle = style.getPropertyValue(color);
    ctx.lineWidth = width;
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.stroke();
  };
  line('--raw', 2, (i) => trail[i].rawX, (i) => trail[i].rawY);
  line('--filtered', 4, (i) => trail[i].x, (i) => trail[i].y);
}
