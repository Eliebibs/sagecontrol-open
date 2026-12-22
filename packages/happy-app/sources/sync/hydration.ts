import { usePanesStore } from '@/panes/panesStore';
import { collectLeaves } from '@/panes/paneTree';
import { storage } from './storage';
import { deriveHydration, type Hydration } from './hydrationPhase';

export { deriveHydration, type Hydration } from './hydrationPhase';

export function useHydration(): Hydration {
    const isDataReady = storage((s) => s.isDataReady);
    const hasPersistedAgents = usePanesStore((s) => s.tabs.some((tab) =>
        collectLeaves(tab.root).some((leaf) => (!leaf.kind || leaf.kind === 'session') && !!leaf.sessionId)));
    return deriveHydration({ isDataReady, hasPersistedAgents });
}
