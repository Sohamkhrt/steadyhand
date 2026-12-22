import { useState } from 'react';
import { AMPLITUDE_RANGE, FREQUENCY_RANGE, TREMOR_PRESETS } from '../dsp/tremorSimulator';
import type { SteadyEngine } from '../engine/steadyEngine';
import { useEngineVersion } from '../engine/useEngineVersion';
import { Slider } from './Slider';

// Q spans decades, so its slider works on a log scale.
const LOG_Q = { min: Math.log10(300), max: Math.log10(20000) };
const LOG_R = { min: -1, max: 2 };

export function ControlBar({ engine }: { engine: SteadyEngine }) {
  useEngineVersion(engine);
  const [advanced, setAdvanced] = useState(false);
  const { tremor, tuning } = engine;

  return (
    <div className="controls">
      <fieldset className="control-group">
        <legend>Tremor simulator</legend>
        <div className="segments">
          {TREMOR_PRESETS.map((p) => (
            <label key={p.id}>
              <input
                type="radio"
                name="tremor-preset"
                checked={tremor.preset === p.id}
                onChange={() => engine.setTremor({ preset: p.id, frequencyHz: p.frequencyHz, amplitudePx: p.amplitudePx })}
              />
              <span>
                {p.label}
                <small>{p.range}</small>
              </span>
            </label>
          ))}
        </div>
        <Slider
          label="Frequency"
          {...FREQUENCY_RANGE}
          value={tremor.frequencyHz}
          display={`${tremor.frequencyHz.toFixed(1)} Hz`}
          onChange={(frequencyHz) => engine.setTremor({ ...tremor, preset: 'custom', frequencyHz })}
        />
        <Slider
          label="Amplitude"
          {...AMPLITUDE_RANGE}
          value={tremor.amplitudePx}
          display={`${tremor.amplitudePx} px`}
          onChange={(amplitudePx) => engine.setTremor({ ...tremor, preset: 'custom', amplitudePx })}
        />
      </fieldset>

      <fieldset className="control-group">
        <legend>Filter</legend>
        {advanced ? (
          <>
            <Slider
              label="Motion Q"
              hint="Kalman process noise: the hand acceleration to expect, px/s². Higher follows fast moves sooner."
              {...LOG_Q}
              step={0.01}
              value={Math.log10(tuning.q)}
              display={`${Math.round(tuning.q)}`}
              onChange={(v) => engine.setTuning({ ...tuning, q: 10 ** v })}
            />
            <Slider
              label="Noise R"
              hint="Kalman measurement noise: variance of the pointer reading, px². Higher smooths more."
              {...LOG_R}
              step={0.01}
              value={Math.log10(tuning.r)}
              display={tuning.r.toFixed(1)}
              onChange={(v) => engine.setTuning({ ...tuning, r: 10 ** v })}
            />
          </>
        ) : (
          <Slider
            label="Steadiness"
            hint="Higher is smoother, with a little more delay."
            min={0}
            max={100}
            step={1}
            value={engine.steadiness}
            display={`${engine.steadiness}`}
            onChange={(v) => engine.setSteadiness(v)}
          />
        )}
        <button
          type="button"
          className="quiet"
          onClick={() => {
            // Leaving manual tuning puts the slider back in charge of Q and R.
            if (advanced) engine.setSteadiness(engine.steadiness);
            setAdvanced(!advanced);
          }}
        >
          {advanced ? 'Use Steadiness' : 'Set Q and R'}
        </button>
        <label className="check">
          <input type="checkbox" checked={engine.autoClick} onChange={(e) => engine.setAutoClick(e.target.checked)} />
          <span>
            Auto-click
            <small>after a 2 s rest</small>
          </span>
        </label>
      </fieldset>
    </div>
  );
}
