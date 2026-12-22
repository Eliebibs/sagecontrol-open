import type { Router } from "expo-router"
import { useRouter } from "expo-router"
import { storage } from '@/sync/storage';
import { trackSessionSwitched } from '@/track';
import { usePanesStore } from '@/panes/panesStore';
import { navigateToWorkspaceSession } from '@/navigation/workspace-navigation';

export function navigateToSession(router: Router, sessionId: string) {
    const session = storage.getState().sessions[sessionId];
    if (session) {
        trackSessionSwitched(session);
    }

    usePanesStore.getState().openSession(sessionId);
    navigateToWorkspaceSession(router, sessionId);
}

export function useNavigateToSession() {
    const router = useRouter();
    return (sessionId: string) => {
        navigateToSession(router, sessionId);
    }
}
