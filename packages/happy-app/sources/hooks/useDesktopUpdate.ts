import * as React from 'react';
import { AppState } from 'react-native';

const POLL_MS = 60 * 1000;

const FAILURES_BEFORE_VISIBLE = 3;

function isTauriRuntime(): boolean {
    return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function tauriInvoke<T>(cmd: string): Promise<T> {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<T>(cmd);
}

export interface DesktopUpdate {
    updateReady: boolean;
    pendingBuildId: string | null;
    checkFailed: boolean;
    restartApp: () => Promise<void>;
}

interface DesktopBuildIds {
    runningBuildId: string;
    installedBuildId: string | null;
}

export function useDesktopUpdate(): DesktopUpdate {
    const [updateReady, setUpdateReady] = React.useState(false);
    const [pendingBuildId, setPendingBuildId] = React.useState<string | null>(null);
    const [checkFailed, setCheckFailed] = React.useState(false);

    React.useEffect(() => {
        if (!isTauriRuntime()) return;

        let cancelled = false;
        let consecutiveFailures = 0;

        const check = async () => {
            try {
                const ids = await tauriInvoke<DesktopBuildIds>('desktop_build_ids');
                if (cancelled) return;
                if (!ids.runningBuildId || !ids.installedBuildId) throw new Error('missing desktop build id');
                consecutiveFailures = 0;
                setCheckFailed(false);
                const hasStagedUpdate = ids.installedBuildId !== ids.runningBuildId;
                setUpdateReady(hasStagedUpdate);
                setPendingBuildId(hasStagedUpdate ? ids.installedBuildId : null);
            } catch {
                if (cancelled) return;
                consecutiveFailures += 1;
                if (consecutiveFailures >= FAILURES_BEFORE_VISIBLE) setCheckFailed(true);
            }
        };

        void check();
        const interval = setInterval(check, POLL_MS);
        const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void check(); });
        return () => { cancelled = true; clearInterval(interval); sub.remove(); };
    }, []);

    const restartApp = React.useCallback(async () => {
        try {
            await tauriInvoke('restart_app');
        } catch {
        }
    }, []);

    return { updateReady, pendingBuildId, checkFailed, restartApp };
}
