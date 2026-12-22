import { useCallback, useEffect, useRef } from 'react';
import { MAX_THETA, SpiralTemplate, TURNS } from '../dsp/spiral';
import type { SteadyEngine } from '../engine/steadyEngine';
import type { SpiralPhase, SpiralTask } from '../engine/spiralTask';
import { useEngineVersion } from '../engine/useEngineVersion';
import { useStagePointer } from '../engine/useStagePointer';
import { Canvas } from './Canvas';
import { drawCursor, drawDwellRing, strokePath } from './drawing';
import { percent, px, times } from './format';
import { SpectrumChart } from './SpectrumChart';
import type { Palette } from './theme';
import { TremorReadout } from './TremorReadout';

const STATUS: Record<SpiralPhase, string> = {
  ready: 'Click the centre dot, then follow the spiral outward. Dragging works too.',
  tracing: 'Follow the spiral. It finishes by itself at the outer end, or click to stop early.',
  done: 'Trace complete. Open the report, or click the centre dot to trace again.',
  'off-start': 'Start on the dot at the centre of the spiral.',
  'too-short': 'That trace was too short to measure. Follow at least one full turn.',
};

const AUTO_CLICK_STATUS: Partial<Record<SpiralPhase, string>> = {
  ready: 'Rest on the centre dot for 2 seconds, then follow the spiral outward.',
  done: 'Trace complete. Open the report, or rest on the centre dot to trace again.',
};

interface SpiralViewProps {
  engine: SteadyEngine;
  task: SpiralTask;
  onReport: () => void;
}

export function SpiralView({ engine, task, onReport }: SpiralViewProps) {
  useEngineVersion(engine);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      const center = { x: width / 2, y: height / 2 };
      const radius = Math.min(width, height) / 2 - 26;
      // A finished trace survives a mode switch. A real resize starts over.
      const old = task.template;
      if (old.radius !== radius || old.center.x !== center.x || old.center.y !== center.y) {
        task.setTemplate(new SpiralTemplate(center, radius));
        engine.notify();
      }
      engine.jumpTo(center.x, center.y);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [engine, task]);

  useEffect(() => engine.onSample((s) => task.sample(s)), [engine, task]);

  const handlers = useRef({
    onPress: () => task.press(engine.current),
    onRelease: ({ pointerType }: { pointerType: string }) => task.release(engine.current.t, pointerType),
    // A pause while tracing is not a wish to stop.
    allowAutoClick: () => task.phase !== 'tracing',
  });
  useStagePointer(stage, engine, handlers);

  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, _w: number, _h: number, palette: Palette) => {
      const { template } = task;
      const guide = template.polyline();
      strokePath(ctx, guide.map((p) => p.x), guide.map((p) => p.y), palette.muted, 2, 0.5);

      const tracing = task.phase === 'tracing';
      if (!tracing) {
        ctx.save();
        ctx.fillStyle = palette.ink;
        ctx.beginPath();
        ctx.arc(template.center.x, template.center.y, 7, 0, 2 * Math.PI);
        ctx.fill();
        const end = template.pointAt(MAX_THETA);
        ctx.fillStyle = palette.muted;
        ctx.beginPath();
        ctx.arc(end.x, end.y, 5, 0, 2 * Math.PI);
        ctx.fill();
        if (task.phase !== 'done') {
          ctx.font = `600 15px ${palette.font}`;
          ctx.fillStyle = palette.ink;
          ctx.textAlign = 'center';
          ctx.fillText('Start', template.center.x, template.center.y - 16);
        }
        ctx.restore();
      }

      strokePath(ctx, task.rawX, task.rawY, palette.raw, 1.75, 0.9);
      strokePath(ctx, task.x, task.y, palette.filtered, 3.5);
      const c = engine.current;
      drawCursor(ctx, c.rawX, c.rawY, 'raw', palette);
      drawDwellRing(ctx, c.x, c.y, engine.dwell.progress, palette);
      drawCursor(ctx, c.x, c.y, 'filtered', palette);
    },
    [engine, task],
  );

  const result = task.finished?.result ?? null;
  return (
    <main className="spiral">
      <section className="spiral-stage" aria-label="Archimedes spiral">
        <p className={`status is-${task.phase}`} role="status">
          {(engine.autoClick && AUTO_CLICK_STATUS[task.phase]) || STATUS[task.phase]}
        </p>
        <div ref={stage} className="stage">
          <Canvas engine={engine} draw={draw} className="stage-canvas" />
        </div>
      </section>
      <aside className="spiral-side">
        <TremorReadout engine={engine} />
        <figure>
          <figcaption>
            Frequency spectrum <span className="key-raw">Removed</span> <span className="key-filtered">Still there</span>
          </figcaption>
          <SpectrumChart engine={engine} />
        </figure>
        <table className="versus">
          <caption>{result ? 'This trace' : `Trace progress: ${task.turns.toFixed(1)} of ${TURNS} turns`}</caption>
          <thead>
            <tr>
              <td />
              <th scope="col">Ideal</th>
              <th scope="col" className="key-raw">
                Raw
              </th>
              <th scope="col" className="key-filtered">
                Steadied
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Path length, vs. ideal</th>
              <td>1.00×</td>
              <td>{times(result?.raw.tortuosity ?? null)}</td>
              <td>{times(result?.filtered.tortuosity ?? null)}</td>
            </tr>
            <tr>
              <th scope="row">Distance from spiral</th>
              <td>0.0 px</td>
              <td>{px(result?.raw.deviation ?? null)}</td>
              <td>{px(result?.filtered.deviation ?? null)}</td>
            </tr>
            <tr>
              <th scope="row">Tremor jitter</th>
              <td>0.0 px</td>
              <td>{px(result?.rawJitter ?? null)}</td>
              <td>{px(result?.filteredJitter ?? null)}</td>
            </tr>
          </tbody>
        </table>
        <div className="actions">
          <button type="button" className="primary" disabled={!result} onClick={onReport}>
            Open report{result?.suppression != null ? `, ${percent(result.suppression)} suppressed` : ''}
          </button>
          <button
            type="button"
            className="quiet"
            disabled={task.phase === 'ready'}
            onClick={() => {
              task.reset();
              engine.notify();
            }}
          >
            Clear trace
          </button>
        </div>
      </aside>
    </main>
  );
}
