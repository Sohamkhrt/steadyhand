import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SteadyEngine } from '../engine/steadyEngine';
import { TargetTask, type Target } from '../engine/targetTask';
import { TraceTask } from '../engine/traceTask';
import { useEngineVersion } from '../engine/useEngineVersion';
import { ComparePanel, type StageLayout } from './ComparePanel';
import { SignalStrip } from './SignalStrip';
import { SpectrumChart } from './SpectrumChart';
import { TremorReadout } from './TremorReadout';

function layoutFor(width: number, height: number): StageLayout {
  const compact = width < 440;
  const target = (label: string, done: string, cx: number, cy: number, w: number, h: number): Target => ({
    label,
    done,
    w,
    h,
    x: Math.round(cx * width - w / 2),
    y: Math.round(cy * height - h / 2),
  });
  return {
    width,
    height,
    traceTop: height * 0.68,
    guide: { x1: 36, x2: width - 36, y: Math.round(height * 0.84) },
    // Everyday control sizes: a dialog button, a toolbar button, a small inline button.
    targets: [
      target('Confirm Dose', 'Confirmed', compact ? 0.26 : 0.2, 0.2, 108, 32),
      target('Sign Form', 'Signed', compact ? 0.78 : 0.8, 0.26, 88, 28),
      target('Send Message', 'Sent', 0.5, 0.5, 108, 24),
    ],
  };
}

export function CompareView({ engine }: { engine: SteadyEngine }) {
  useEngineVersion(engine);
  const targets = useMemo(() => new TargetTask(), []);
  const trace = useMemo(() => new TraceTask(), []);
  const [layout, setLayout] = useState<StageLayout | null>(null);

  const onSize = useCallback(
    (width: number, height: number) => {
      if (!width || !height) return;
      const next = layoutFor(width, height);
      targets.setTargets(next.targets);
      trace.reset();
      // Rest the hand mid-stage, so the difference shows before anyone touches the mouse.
      if (!engine.touched) engine.jumpTo(width * 0.5, height * 0.36);
      setLayout(next);
    },
    [engine, targets, trace],
  );

  useEffect(
    () =>
      engine.onSample((s) => {
        if (engine.touched) targets.sample(s);
        trace.sample(s);
      }),
    [engine, targets, trace],
  );

  const handlers = useRef({ onPress: () => {}, onRelease: () => {}, allowAutoClick: (): boolean => false });
  useEffect(() => {
    handlers.current = {
      onPress: () => {
        if (!layout) return;
        if (engine.current.y > layout.traceTop) trace.begin();
        else targets.press(engine.current);
      },
      onRelease: () => {
        if (layout) trace.end(layout.guide.y);
      },
      // The line needs a drag, which a single click cannot do.
      allowAutoClick: () => layout !== null && engine.current.y <= layout.traceTop,
    };
  }, [engine, layout, targets, trace]);

  const shared = { engine, layout, targets, trace, handlers };
  const restart = () => {
    targets.reset();
    trace.reset();
    engine.notify();
  };

  return (
    <main className="compare">
      <div className="task-line">
        <p>
          {engine.autoClick
            ? 'Rest on the lit button for 2 seconds to click it. Tracing the line still needs a press and drag.'
            : 'Click the lit button, then press and drag along the line.'}{' '}
          Both cursors follow the same hand, and every click is judged on both sides.
        </p>
        <button type="button" className="quiet" onClick={restart}>
          Clear scores
        </button>
      </div>
      <div className="panels">
        <ComparePanel side="raw" onSize={onSize} {...shared} />
        <ComparePanel side="filtered" {...shared} />
      </div>
      <div className="lab">
        <figure>
          <figcaption>
            Last 4 seconds <span className="key-raw">Raw</span> <span className="key-filtered">Steadied</span>
            <span className="key-note">Removed tremor below</span>
          </figcaption>
          <SignalStrip engine={engine} />
        </figure>
        <figure>
          <figcaption>
            Frequency spectrum <span className="key-raw">Removed</span> <span className="key-filtered">Still there</span>
          </figcaption>
          <SpectrumChart engine={engine} />
        </figure>
        <TremorReadout engine={engine} />
      </div>
    </main>
  );
}
