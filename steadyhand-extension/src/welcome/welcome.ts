import { runSteadier } from '../content/controller';
import { TREMOR_PRESETS, type TremorPreset } from '../core/dsp/tremorSimulator';
import { autoClickChoices } from '../shared/autoClick';
import { describe } from '../shared/reading';
import { loadState, onStateChange, saveSession, saveSettings } from '../shared/settings';
import { drawTrace } from '../shared/trace';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function main(): Promise<void> {
  const { engine } = runSteadier({ ignorePause: true });
  const state = await loadState();
  const power = $<HTMLButtonElement>('power');
  const practice = $<HTMLSelectElement>('practice');
  for (const p of TREMOR_PRESETS) practice.add(new Option(p.amplitudePx ? `${p.label}, ${p.frequencyHz} Hz` : p.label, p.id));

  const showAutoClick = autoClickChoices($('auto-click'));
  const render = () => {
    showAutoClick(state.autoClick);
    power.textContent = state.enabled ? 'Turn off SteadyHand' : 'Turn on SteadyHand';
    $('status').textContent = state.enabled
      ? 'SteadyHand is on. Reload pages that were already open to use it there.'
      : 'SteadyHand is off until you turn it on.';
    practice.value = state.practiceTremor;
    renderReading();
  };
  const renderReading = () => {
    const { headline, detail } = state.enabled
      ? describe(engine.pipeline.analysis, engine.touched)
      : { headline: 'SteadyHand is off', detail: 'Turn it on above to try these.' };
    const strong = document.createElement('strong');
    strong.textContent = headline;
    $('reading').replaceChildren(strong, document.createElement('br'), detail);
  };

  power.addEventListener('click', () => void saveSettings({ enabled: !state.enabled }));
  practice.addEventListener('change', () => void saveSession({ practiceTremor: practice.value as TremorPreset['id'] }));
  for (const el of document.querySelectorAll<HTMLElement>('[data-press]')) {
    el.addEventListener('click', () => ($('pressed').textContent = `You pressed ${el.dataset.press}.`));
  }
  onStateChange((change) => {
    Object.assign(state, change);
    if (Object.keys(change).some((key) => key !== 'recent')) render();
  });
  engine.subscribe(renderReading);
  engine.onFrame(() => drawTrace($<HTMLCanvasElement>('trace'), engine, state.enabled));
  render();
}

void main();
