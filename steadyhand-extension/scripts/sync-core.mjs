// Refreshes the filter code and style tokens shared with the SteadyHand web app.
// Usage: npm run sync-core -- ../steadyhand
//
// src/core/engine/steadyEngine.ts is not copied. The web app's version warms its filter up on a
// simulated tremor, which would make the extension report a tremor its user does not have.
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';

const [app = '../steadyhand'] = process.argv.slice(2);
const root = join(import.meta.dirname, '..');
const shared = ['biquad', 'fft', 'kalman', 'metrics', 'pipeline', 'ringBuffer', 'tremorSimulator'].map((f) => `dsp/${f}.ts`);
for (const file of shared) copyFileSync(join(app, 'src', file), join(root, 'src/core', file));
copyFileSync(join(app, 'src/styles/tokens.css'), join(root, 'src/tokens.css'));
console.log(`Copied ${shared.length + 1} files.`);
