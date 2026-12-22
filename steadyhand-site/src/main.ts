import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import { HeroDemo } from './demo';
import { drawScalePicture, drawSpiralPicture } from './pictures';
import { SpectrumChart } from './spectrum';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const demo = new HeroDemo(reducedMotion);
const chart = new SpectrumChart();
const pause = document.querySelector<HTMLButtonElement>('#pause')!;

const visible = new Set<Element>();
let paused = false;
let request = 0;

function frame(): void {
  demo.frame(performance.now());
  chart.draw(demo.engine.pipeline.analysis);
  request = requestAnimationFrame(frame);
}

/** Runs only while the demo or its chart is on screen and nobody has paused it. */
function update(): void {
  const run = !paused && visible.size > 0;
  if (run && !request) {
    demo.resume(performance.now());
    request = requestAnimationFrame(frame);
  } else if (!run && request) {
    cancelAnimationFrame(request);
    request = 0;
  }
}

const watcher = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (e.isIntersecting) visible.add(e.target);
    else visible.delete(e.target);
  }
  update();
});
for (const id of ['stage', 'spectrum-canvas']) watcher.observe(document.getElementById(id)!);

pause.addEventListener('click', () => {
  paused = !paused;
  pause.textContent = paused ? 'Play' : 'Pause';
  update();
});

document.querySelector('#print')!.addEventListener('click', () => window.print());

drawScalePicture(document.querySelector<HTMLCanvasElement>('#scale-canvas')!);
drawSpiralPicture(document.querySelector<HTMLCanvasElement>('#spiral-canvas')!);
