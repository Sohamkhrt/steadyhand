import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type { SteadyEngine } from '../engine/steadyEngine';
import type { Side, Target, TargetTask } from '../engine/targetTask';
import type { TraceTask } from '../engine/traceTask';
import { useStagePointer } from '../engine/useStagePointer';
import { Canvas } from './Canvas';
import { drawCursor, drawDwellRing, drawTrail, strokePath } from './drawing';
import { percent, px, seconds, times } from './format';
import type { Palette } from './theme';

export interface StageLayout {
  width: number;
  height: number;
  targets: Target[];
  guide: { x1: number; x2: number; y: number };
  /** Presses below this height start a trace, above it they are clicks. */
  traceTop: number;
}

interface ComparePanelProps {
  side: Side;
  engine: SteadyEngine;
  layout: StageLayout | null;
  targets: TargetTask;
  trace: TraceTask;
  handlers: RefObject<{ onPress: () => void; onRelease: () => void; allowAutoClick: () => boolean }>;
  onSize?: (width: number, height: number) => void;
}

const TITLES: Record<Side, { title: string; note: string }> = {
  raw: { title: 'Raw input', note: 'What the computer receives' },
  filtered: { title: 'SteadyHand', note: 'Same input, tremor removed' },
};

const MARK_MS = 1400;

export function ComparePanel({ side, engine, layout, targets, trace, handlers, onSize }: ComparePanelProps) {
  const stage = useRef<HTMLDivElement>(null);
  useStagePointer(stage, engine, handlers);

  useEffect(() => {
    if (!onSize || !stage.current) return;
    const observer = new ResizeObserver(([entry]) => onSize(entry.contentRect.width, entry.contentRect.height));
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, [onSize]);

  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, _w: number, _h: number, palette: Palette) => {
      const path = trace.paths[side];
      strokePath(ctx, path.x, path.y, palette[side], side === 'raw' ? 2.5 : 3.5);
      if (!trace.drawing) drawTrail(ctx, engine.trail, side, palette);

      const mark = targets.marks[side];
      const now = engine.current.t;
      if (mark && !mark.hit && now - mark.t < MARK_MS) {
        ctx.save();
        ctx.globalAlpha = 1 - ((now - mark.t) / MARK_MS) ** 3;
        ctx.strokeStyle = palette.miss;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(mark.x - 7, mark.y - 7);
        ctx.lineTo(mark.x + 7, mark.y + 7);
        ctx.moveTo(mark.x + 7, mark.y - 7);
        ctx.lineTo(mark.x - 7, mark.y + 7);
        ctx.stroke();
        ctx.restore();
      }

      const c = engine.current;
      if (side === 'raw') drawCursor(ctx, c.rawX, c.rawY, side, palette);
      else {
        drawDwellRing(ctx, c.x, c.y, engine.dwell.progress, palette);
        drawCursor(ctx, c.x, c.y, side, palette);
      }
    },
    [engine, side, targets, trace],
  );

  const score = targets.score(side);
  const mark = targets.marks[side];
  const markLive = mark !== null && engine.current.t - mark.t < MARK_MS;
  const traceScore = trace.scores?.[side] ?? null;
  const analysis = engine.pipeline.analysis;
  const jitter = analysis ? (side === 'raw' ? analysis.rawJitter : analysis.filteredJitter) : null;

  return (
    <section className={`panel panel-${side}`} aria-label={TITLES[side].title}>
      <h2>
        {TITLES[side].title}
        <small>{TITLES[side].note}</small>
      </h2>
      <div ref={stage} className="stage">
        {layout?.targets.map((t, i) => {
          const marked = markLive && mark.target === i;
          const state = marked ? (mark.hit ? 'hit' : 'miss') : i === targets.active ? 'active' : 'idle';
          return (
            <div key={t.label} className={`target is-${state}`} style={{ left: t.x, top: t.y, width: t.w, height: t.h }}>
              {marked ? (mark.hit ? t.done : 'Missed') : t.label}
            </div>
          );
        })}
        {layout && (
          <svg className="guide" style={{ top: layout.guide.y - 6 }} width={layout.width} height={12} aria-hidden="true">
            <line x1={layout.guide.x1} x2={layout.guide.x2} y1={6} y2={6} />
            <circle cx={layout.guide.x1} cy={6} r="6" />
            <circle cx={layout.guide.x2} cy={6} r="6" />
          </svg>
        )}
        <Canvas engine={engine} draw={draw} className="stage-canvas" />
      </div>
      <dl className="scores">
        <div>
          <dt>Clicks on target</dt>
          <dd>
            {score.presses ? percent((100 * score.hits) / score.presses) : '–'}
            {score.presses > 0 && (
              <small>
                {score.hits} of {score.presses}
              </small>
            )}
          </dd>
        </div>
        <div>
          <dt>Time to settle on target</dt>
          <dd>
            {score.presses > 0 && score.settled === 0 ? 'Never' : seconds(score.meanTimeMs)}
            {score.settled > 0 && score.settled < score.presses && (
              <small>
                in {score.settled} of {score.presses}
              </small>
            )}
          </dd>
        </div>
        <div>
          <dt>Path jitter</dt>
          <dd>{px(jitter)}</dd>
        </div>
        <div>
          <dt>Traced line, vs. ideal length</dt>
          <dd>{times(traceScore?.tortuosity ?? null)}</dd>
        </div>
      </dl>
    </section>
  );
}
