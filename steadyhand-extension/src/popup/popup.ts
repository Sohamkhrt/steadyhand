import { runSteadier } from '../content/controller';
import { TREMOR_PRESETS, type TremorPreset } from '../core/dsp/tremorSimulator';
import type { SiteReply } from '../shared/messages';
import { autoClickChoices } from '../shared/autoClick';
import { describe } from '../shared/reading';
import { loadState, onStateChange, saveSession, saveSettings } from '../shared/settings';
import { drawTrace } from '../shared/trace';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const enabled = $<HTMLInputElement>('enabled');
const steadiness = $<HTMLInputElement>('steadiness');
const practice = $<HTMLSelectElement>('practice');
const site = $<HTMLInputElement>('site');
const siteNote = $('site-note');
const reading = $('reading');

/** Which site the current tab shows, or null where extensions cannot run or the page predates the install. */
async function currentSite(): Promise<string | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) return null;
  const reply = await chrome.tabs.sendMessage<string, SiteReply>(tab.id, 'site', { frameId: 0 }).catch(() => null);
  return reply?.site ?? null;
}

async function main(): Promise<void> {
  // The popup's own controls get the steadied pointer too, on every site.
  const steadier = runSteadier({ ignorePause: true });
  const { engine } = steadier;
  const state = await loadState();
  const host = await currentSite();

  for (const p of TREMOR_PRESETS) practice.add(new Option(p.amplitudePx ? `${p.label}, ${p.frequencyHz} Hz` : p.label, p.id));

  const showAutoClick = autoClickChoices($('auto-click'));
  const render = () => {
    showAutoClick(state.autoClick);
    enabled.checked = state.enabled;
    steadiness.value = String(state.steadiness);
    $('steadiness-value').textContent = String(state.steadiness);
    practice.value = state.practiceTremor;
    site.disabled = host === null || !state.enabled;
    site.checked = host !== null && !state.pausedSites.includes(host);
    renderReading();
  };

  const renderReading = () => {
    const { headline, detail } = state.enabled
      ? describe(engine.pipeline.analysis, engine.touched)
      : { headline: 'SteadyHand is off', detail: 'Your pointer is not being changed.' };
    const strong = document.createElement('strong');
    strong.textContent = headline;
    reading.replaceChildren(strong, detail);
  };

  $('site-label').textContent = `On ${host}`;
  if (host === null) {
    $('site-row').hidden = true;
    siteNote.hidden = false;
    siteNote.textContent = 'Not running here. Reload the page to start it. Browser settings pages and the web store never allow extensions.';
  }

  enabled.addEventListener('change', () => void saveSettings({ enabled: enabled.checked }));
  steadiness.addEventListener('input', () => {
    $('steadiness-value').textContent = steadiness.value;
    engine.setSteadiness(Number(steadiness.value));
  });
  steadiness.addEventListener('change', () => void saveSettings({ steadiness: Number(steadiness.value) }));
  practice.addEventListener('change', () => void saveSession({ practiceTremor: practice.value as TremorPreset['id'] }));
  site.addEventListener('change', () => {
    if (host === null) return;
    const others = state.pausedSites.filter((s) => s !== host);
    void saveSettings({ pausedSites: site.checked ? others : [...others, host] });
  });

  onStateChange((change) => {
    Object.assign(state, change);
    if (Object.keys(change).some((key) => key !== 'recent')) render();
  });
  engine.subscribe(renderReading);
  engine.onFrame(() => drawTrace($<HTMLCanvasElement>('trace'), engine, state.enabled));

  const [command] = await chrome.commands.getAll().then((all) => all.filter((c) => c.name === 'toggle'));
  $('shortcut').textContent = command?.shortcut ? `On or off: ${command.shortcut}` : '';
  render();
}

void main();
