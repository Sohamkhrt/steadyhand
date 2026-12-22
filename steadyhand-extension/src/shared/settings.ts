import { DEFAULT_STEADINESS } from '../core/dsp/pipeline';
import { TREMOR_PRESETS, type TremorPreset } from '../core/dsp/tremorSimulator';

/** Kept until the extension is removed. */
export interface Settings {
  enabled: boolean;
  steadiness: number;
  /** Seconds the steadied pointer rests before it clicks by itself. 0 is off. */
  autoClick: number;
  /** Host names where SteadyHand stays off. */
  pausedSites: string[];
}

/** Kept in memory and cleared when the browser closes. */
export interface Session {
  /** Practice tremor added to the pointer, so people with steady hands can try the filter. */
  practiceTremor: TremorPreset['id'];
  /** The latest pointer movement, so a new page starts with a filter that already knows the tremor. */
  recent: RecentMovement | null;
}

export interface RecentMovement {
  savedAt: number;
  /** Relative to the last sample. Carries no page position. */
  dx: number[];
  dy: number[];
}

const SETTINGS: Settings = { enabled: false, steadiness: DEFAULT_STEADINESS, autoClick: 0, pausedSites: [] };
const SESSION: Session = { practiceTremor: 'off', recent: null };

export type State = Settings & Session;

export async function loadState(): Promise<State> {
  const [settings, session] = await Promise.all([
    chrome.storage.local.get<Settings>({ ...SETTINGS }),
    // The worker opens session storage to content scripts; until it has, use the defaults.
    chrome.storage.session.get<Session>({ ...SESSION }).catch(() => SESSION),
  ]);
  return { ...settings, ...session };
}

export const saveSettings = (change: Partial<Settings>): Promise<void> => chrome.storage.local.set(change);
export const saveSession = (change: Partial<Session>): Promise<void> => chrome.storage.session.set(change);

/** Calls back with only the keys that changed. */
export function onStateChange(fn: (change: Partial<State>) => void): () => void {
  const defaults: State = { ...SETTINGS, ...SESSION };
  const listener = (changes: Record<string, chrome.storage.StorageChange>) => {
    const change = Object.fromEntries(
      Object.entries(changes).map(([key, c]) => [key, c.newValue ?? defaults[key as keyof State]]),
    );
    fn(change as Partial<State>);
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

export function tremorFor(id: TremorPreset['id']): TremorPreset {
  return TREMOR_PRESETS.find((p) => p.id === id) ?? TREMOR_PRESETS[0];
}
