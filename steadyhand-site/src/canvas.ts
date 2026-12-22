export interface Surface {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
}

/** Sizes a canvas to its box at the screen's pixel density and clears it. */
export function prepare(canvas: HTMLCanvasElement): Surface {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const ratio = window.devicePixelRatio || 1;
  const pw = Math.round(w * ratio);
  const ph = Math.round(h * ratio);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.lineJoin = ctx.lineCap = 'round';
  return { ctx, w, h };
}

/** Redraws a still picture when its box changes size. */
export function drawOnResize(canvas: HTMLCanvasElement, draw: (s: Surface) => void): void {
  new ResizeObserver(() => draw(prepare(canvas))).observe(canvas);
}

const styles = getComputedStyle(document.documentElement);
const token = (name: string) => styles.getPropertyValue(name).trim();

/** The app's own colours, from tokens.css. */
export const color = {
  raw: token('--raw'),
  steady: token('--filtered'),
  ink: token('--ink'),
  muted: token('--muted'),
  line: token('--line'),
  band: token('--band'),
  miss: token('--miss'),
  edge: token('--cursor-edge'),
};
export const font = token('--font');

export function line(ctx: CanvasRenderingContext2D, points: Iterable<readonly [number, number]>, stroke: string, width: number): void {
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  ctx.stroke();
}
