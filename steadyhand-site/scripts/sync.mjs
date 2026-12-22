// Copies the current web app, downloads, filter code and style tokens into this site.
// Run from this folder, with the other SteadyHand folders beside it: npm run sync
import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const site = resolve(import.meta.dirname, '..');
const from = resolve(process.argv[2] ?? resolve(site, '..'));
const app = resolve(from, 'steadyhand');

if (!existsSync(resolve(app, 'node_modules'))) execSync('npm ci', { cwd: app, stdio: 'inherit' });
execSync('npm run build', { cwd: app, stdio: 'inherit' });
rmSync(resolve(site, 'public/app'), { recursive: true, force: true });
cpSync(resolve(app, 'dist'), resolve(site, 'public/app'), { recursive: true });

rmSync(resolve(site, 'src/core'), { recursive: true, force: true });
for (const file of [
  'dsp/biquad.ts',
  'dsp/fft.ts',
  'dsp/kalman.ts',
  'dsp/metrics.ts',
  'dsp/pipeline.ts',
  'dsp/ringBuffer.ts',
  'dsp/spiral.ts',
  'dsp/tremorSimulator.ts',
  'engine/dwellClicker.ts',
  'engine/steadyEngine.ts',
  'engine/targetTask.ts',
])
  cpSync(resolve(app, 'src', file), resolve(site, 'src/core', file));
cpSync(resolve(app, 'src/styles/tokens.css'), resolve(site, 'src/tokens.css'));

mkdirSync(resolve(site, 'public/downloads'), { recursive: true });
for (const zip of ['steadyhand-windows.zip', 'steadyhand-extension.zip'])
  // Without a freshly packed zip beside the folders, the site keeps the one it has.
  if (existsSync(resolve(from, zip))) cpSync(resolve(from, zip), resolve(site, 'public/downloads', zip));
cpSync(resolve(from, 'steadyhand-windows/screenshot.png'), resolve(site, 'public/images/windows-app.png'));
