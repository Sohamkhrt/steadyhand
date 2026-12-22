import { useEffect, useMemo, useRef } from 'react';
import { BAND_LABEL } from '../dsp/metrics';
import { recordingToCsv, recordingToJson } from '../dsp/recording';
import { downloadText } from '../engine/download';
import type { FinishedSpiral } from '../engine/spiralTask';
import { strokePath } from './drawing';
import { hz, percent, px, times } from './format';
import { drawSpectrum, maxPower } from './SpectrumChart';
import { PAPER } from './theme';

const TEMPLATE_GREY = '#8b969d';

/** Renders to a 2x image, so the picture prints sharply and does not depend on the live canvas. */
function snapshot(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): string {
  const canvas = document.createElement('canvas');
  canvas.width = width * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(2, 2);
  draw(ctx);
  return canvas.toDataURL('image/png');
}

function spiralImage({ recording: rec }: FinishedSpiral): string {
  const size = 480;
  return snapshot(size, size, (ctx) => {
    const { center, radius } = rec.template;
    const k = (size / 2 - 34) / radius;
    ctx.translate(size / 2, size / 2);
    ctx.scale(k, k);
    ctx.translate(-center.x, -center.y);
    const guide = rec.template.polyline();
    strokePath(ctx, guide.map((p) => p.x), guide.map((p) => p.y), TEMPLATE_GREY, 1.5 / k);
    strokePath(ctx, rec.rawX, rec.rawY, PAPER.raw, 1.2 / k, 0.85);
    strokePath(ctx, rec.filteredX, rec.filteredY, PAPER.filtered, 2.6 / k);
  });
}

interface ReportDialogProps {
  finished: FinishedSpiral;
  onClose: () => void;
}

export function ReportDialog({ finished, onClose }: ReportDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const { recording: rec, result } = finished;

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const spiral = useMemo(() => spiralImage(finished), [finished]);
  const spectrum = useMemo(
    () =>
      snapshot(480, 190, (ctx) =>
        drawSpectrum(
          ctx,
          480,
          190,
          { removed: result.spectrum, peakHz: result.peakHz, ceiling: Math.max(0.4, maxPower(result.spectrum) * 1.25) },
          { ...PAPER, font: getComputedStyle(document.documentElement).fontFamily },
        ),
      ),
    [result],
  );

  const d = rec.startedAt;
  const two = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}_${two(d.getHours())}${two(d.getMinutes())}`;
  const tremorSize = result.peakHz === null ? 'Under 1 px' : px(result.tremorRms);

  return (
    <dialog ref={ref} className="report" aria-labelledby="report-title" onClose={onClose}>
      <div className="report-actions">
        <button type="button" className="primary" onClick={() => window.print()}>
          Print or save as PDF
        </button>
        <button
          type="button"
          onClick={() => downloadText(`steadyhand_${stamp}.csv`, recordingToCsv(rec), 'text/csv')}
        >
          Download CSV
        </button>
        <button
          type="button"
          onClick={() => downloadText(`steadyhand_${stamp}.json`, recordingToJson(rec, result), 'application/json')}
        >
          Download JSON
        </button>
        <button type="button" className="report-close" onClick={onClose}>
          Close
        </button>
      </div>

      <article className="sheet">
        <header>
          <h2 id="report-title">Spiral tremor report</h2>
          <p>
            SteadyHand, {d.toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' })}
          </p>
        </header>

        {rec.simulated && (
          <p className="sheet-flag">
            Simulated tremor was on for this trace ({rec.simulated.frequencyHz.toFixed(1)} Hz, {rec.simulated.amplitudePx} px
            peak). These figures do not describe a person.
          </p>
        )}

        <dl className="sheet-figures">
          <div>
            <dt>Dominant tremor frequency</dt>
            <dd>{result.peakHz === null ? 'None found' : hz(result.peakHz)}</dd>
          </div>
          <div>
            <dt>Tremor size, RMS</dt>
            <dd>{tremorSize}</dd>
          </div>
          <div>
            <dt>Tremor suppressed</dt>
            <dd>{percent(result.suppression)}</dd>
          </div>
        </dl>
        <p className="sheet-band">
          Classification: <strong>{BAND_LABEL[result.band]}</strong>
        </p>

        <div className="sheet-body">
          <figure>
            <img src={spiral} alt="Traced spiral: raw path in orange and steadied path in green over the grey template" />
            <figcaption>
              <span className="paper-raw">Raw trace</span> <span className="paper-filtered">Steadied trace</span>{' '}
              <span className="paper-guide">Template</span>
            </figcaption>
          </figure>
          <div>
            <figure>
              <img src={spectrum} alt={`Frequency spectrum of the removed tremor. Peak: ${hz(result.peakHz)}`} />
              <figcaption>Spectrum of the removed tremor, averaged over the trace</figcaption>
            </figure>
            <table>
              <thead>
                <tr>
                  <td />
                  <th scope="col">Ideal</th>
                  <th scope="col">Raw</th>
                  <th scope="col">Steadied</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Path length, vs. ideal</th>
                  <td>1.00×</td>
                  <td>{times(result.raw.tortuosity)}</td>
                  <td>{times(result.filtered.tortuosity)}</td>
                </tr>
                <tr>
                  <th scope="row">Distance from spiral, RMS</th>
                  <td>0.0 px</td>
                  <td>{px(result.raw.deviation)}</td>
                  <td>{px(result.filtered.deviation)}</td>
                </tr>
                <tr>
                  <th scope="row">Jitter in 4–12 Hz, RMS</th>
                  <td>0.0 px</td>
                  <td>{px(result.rawJitter)}</td>
                  <td>{px(result.filteredJitter)}</td>
                </tr>
              </tbody>
            </table>
            <p className="sheet-meta">
              {result.durationS.toFixed(1)} s, {result.turns.toFixed(1)} of 3 turns, {rec.rawX.length} samples at{' '}
              {rec.sampleRate} Hz.
              {result.suppressionDb !== null && ` Suppression equals ${result.suppressionDb.toFixed(1)} dB.`}
            </p>
          </div>
        </div>

        <footer>
          This is an assistive measurement tool, not a medical diagnosis. Frequency ranges overlap between conditions, and
          pixel distances depend on the screen. Share the result with a clinician for interpretation.
        </footer>
      </article>
    </dialog>
  );
}
