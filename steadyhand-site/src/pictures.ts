import { color, drawOnResize, line } from './canvas';
import { DEFAULT_STEADINESS, SAMPLE_RATE, TremorPipeline, tuningFor } from './core/dsp/pipeline';
import { MAX_THETA, SpiralTemplate } from './core/dsp/spiral';
import { TREMOR_PRESETS, TremorSimulator } from './core/dsp/tremorSimulator';

const parkinsonian = { ...TREMOR_PRESETS[1], preset: TREMOR_PRESETS[1].id };

/** Two seconds of the simulated tremor over a grid of real-size buttons. */
export function drawScalePicture(canvas: HTMLCanvasElement): void {
  const simulator = new TremorSimulator(SAMPLE_RATE);
  const shake = Array.from({ length: SAMPLE_RATE * 2 }, () => ({ ...simulator.next(parkinsonian) }));
  const ink = '#1c2329';
  drawOnResize(canvas, ({ ctx, w, h }) => {
    const height = 28;
    const gap = 8;
    const width = 84;
    const cx = w / 2;
    const cy = h / 2;
    for (let row = -2; row <= 2; row++)
      for (let col = -4; col <= 4; col++) {
        const x = cx + col * (width + gap) - width / 2;
        const y = cy + row * (height + gap) - height / 2;
        if (x < 0 || x + width > w) continue;
        const aimed = row === 0 && col === 0;
        ctx.beginPath();
        ctx.roundRect(x, y, width, height, 6);
        ctx.fillStyle = aimed ? '#fff' : 'rgb(28 35 41 / 0.16)';
        ctx.fill();
      }
    line(ctx, shake.map((s) => [cx + s.x, cy + s.y] as const), ink, 2.5);
  });
}

/** A spiral traced at an even pace, with the tremor added, before and after the real filter. */
export function drawSpiralPicture(canvas: HTMLCanvasElement): void {
  drawOnResize(canvas, ({ ctx, w, h }) => {
    const radius = Math.min(w, h) / 2 - 26;
    const spiral = new SpiralTemplate({ x: w / 2, y: h / 2 }, radius);
    const simulator = new TremorSimulator(SAMPLE_RATE);
    const pipeline = new TremorPipeline(tuningFor(DEFAULT_STEADINESS));
    // Scaled so the picture shows the same shape at every screen size.
    const tremor = { ...parkinsonian, amplitudePx: radius * 0.085 };
    const raw: [number, number][] = [];
    const steady: [number, number][] = [];
    const seconds = 14;
    const warmUp = 4 * SAMPLE_RATE;
    let theta = 0;
    const speed = spiral.arcLength(MAX_THETA) / (seconds * SAMPLE_RATE);
    for (let i = 0; i < warmUp + seconds * SAMPLE_RATE; i++) {
      if (i > warmUp) theta = Math.min(MAX_THETA, theta + speed / (spiral.b * Math.sqrt(1 + theta * theta)));
      const p = spiral.pointAt(theta);
      const s = simulator.next(tremor);
      const x = p.x + s.x;
      const y = p.y + s.y;
      const out = pipeline.process(x, y);
      if (i <= warmUp) continue;
      raw.push([x, y]);
      steady.push([out.x, out.y]);
    }
    line(ctx, spiral.polyline().map((p) => [p.x, p.y] as const), color.line, 1.5);
    line(ctx, raw, color.raw, 1.5);
    line(ctx, steady, color.steady, 4);
  });
}
