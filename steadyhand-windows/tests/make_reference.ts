/**
 * Runs the web app's own filter and prints what it does, so the C++ port can be checked against it.
 * npx esbuild tests/make_reference.ts --bundle --platform=node --alias:web=../steadyhand/src | node > tests/reference.txt
 */
import { TremorPipeline, tuningFor, SAMPLE_RATE } from 'web/dsp/pipeline';
import { TREMOR_PRESETS, TremorSimulator } from 'web/dsp/tremorSimulator';

TREMOR_PRESETS.forEach((preset, index) => {
  for (const steadiness of [0, 40, 100]) {
    const pipeline = new TremorPipeline(tuningFor(steadiness));
    const simulator = new TremorSimulator(SAMPLE_RATE);
    for (let i = 0; i < 1200; i++) {
      const s = simulator.next({ preset: preset.id, frequencyHz: preset.frequencyHz, amplitudePx: preset.amplitudePx });
      const x = 400 + 300 * Math.sin(i / 90) + s.x;
      const y = 300 + 200 * Math.cos(i / 70) + s.y;
      const o = pipeline.process(x, y);
      if (i % 40 !== 39) continue;
      const a = pipeline.analysis;
      console.log(index, steadiness, i, x, y, o.x, o.y, a?.peakHz ?? -1, a?.tremorRms ?? -1, a?.suppression ?? -1);
    }
  }
});
