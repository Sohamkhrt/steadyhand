import { useSyncExternalStore } from 'react';
import type { SteadyEngine } from './steadyEngine';

/** Re-renders the component whenever the engine announces new readings or a discrete change. */
export function useEngineVersion(engine: SteadyEngine): number {
  return useSyncExternalStore(engine.subscribe, engine.getVersion);
}
