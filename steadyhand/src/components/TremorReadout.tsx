import { BAND_LABEL, classifyTremor } from '../dsp/metrics';
import type { SteadyEngine } from '../engine/steadyEngine';
import { useEngineVersion } from '../engine/useEngineVersion';
import { hz, percent, px } from './format';

/** The live biomarkers measured from the removed signal. */
export function TremorReadout({ engine }: { engine: SteadyEngine }) {
  useEngineVersion(engine);
  const a = engine.pipeline.analysis;
  return (
    <div className="readout">
      <dl>
        <div className="readout-main">
          <dt>Peak tremor frequency</dt>
          <dd>{hz(a?.peakHz ?? null)}</dd>
        </div>
        <div>
          <dt>Tremor size, RMS</dt>
          <dd>{px(a ? (a.peakHz === null ? 0 : a.tremorRms) : null)}</dd>
        </div>
        <div className="is-filtered">
          <dt>Tremor suppressed</dt>
          <dd>{percent(a?.suppression ?? null)}</dd>
        </div>
      </dl>
      <p>{BAND_LABEL[classifyTremor(a?.peakHz ?? null)]}</p>
    </div>
  );
}
