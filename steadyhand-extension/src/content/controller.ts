import { loadState, onStateChange, saveSession, tremorFor, type State } from '../shared/settings';
import { PointerSteadier } from './steadier';

/** Host name of the tab's top page, also from inside a frame. */
function siteName(): string {
  const { ancestorOrigins, hostname } = location;
  const top = ancestorOrigins?.length ? ancestorOrigins[ancestorOrigins.length - 1] : null;
  if (!top || top === 'null') return hostname;
  return new URL(top).hostname;
}

/** Keeps one document's steadier in step with the saved settings. */
export function runSteadier(options: { ignorePause?: boolean } = {}): PointerSteadier {
  const site = siteName();
  let state: State | null = null;

  const steadier = new PointerSteadier(() => {
    const recent = steadier.recentMovement();
    if (recent) attempt(() => saveSession({ recent }));
  });

  /** After an update the old copy of this script loses its extension. It must let go of the pointer. */
  const attempt = (fn: () => Promise<unknown>) => {
    try {
      if (!chrome.runtime?.id) throw new Error('extension was reloaded');
      fn().catch(() => {});
    } catch {
      if (steadier.active) steadier.stop();
    }
  };

  const apply = () => {
    if (!state) return;
    steadier.engine.setSteadiness(state.steadiness);
    steadier.setAutoClick(state.autoClick);
    steadier.setPracticeTremor(tremorFor(state.practiceTremor));
    const wanted = state.enabled && (options.ignorePause || !state.pausedSites.includes(site));
    if (wanted && !steadier.active) steadier.start();
    if (!wanted && steadier.active) steadier.stop();
  };

  attempt(async () => {
    state = await loadState();
    steadier.prime(state.recent);
    apply();
  });

  onStateChange((change) => {
    if (!state) return;
    Object.assign(state, change);
    if (Object.keys(change).some((key) => key !== 'recent')) apply();
  });

  return steadier;
}
