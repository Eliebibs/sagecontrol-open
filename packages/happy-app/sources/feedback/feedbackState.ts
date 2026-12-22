import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { describeWorkspace } from '@/panes/commands';
import { storage } from '@/sync/storage';
import { log } from '@/log';

export interface FeedbackStateBundle {
    workspace: ReturnType<typeof describeWorkspace> | null;
    focusedSessionId: string | null;
    route: string | null;
    realtimeStatus: string | null;
    voiceLogTail: unknown[];
    logTail: string[];
    appVersion: string | null;
    platform: string;
    viewport: { width: number; height: number; dpr: number } | null;
    capturedAt: number;
}

export const FEEDBACK_LOG_TAIL_LINES = 1800;

function focusedSessionIdFrom(view: ReturnType<typeof describeWorkspace> | null): string | null {
    if (!view || !view.activeTab) return null;
    const tab = view.tabs[view.activeTab - 1];
    if (!tab) return null;
    const focused = tab.panes.find((p) => p.focused) ?? tab.panes[0];
    return focused?.sessionId ?? null;
}

function safe<T>(fn: () => T, fallback: T): T {
    try {
        return fn();
    } catch {
        return fallback;
    }
}

export function assembleStateBundle(): FeedbackStateBundle {
    const workspace = safe(() => describeWorkspace(), null);
    const realtimeStatus = safe(() => storage.getState().realtimeStatus as string, null);
    const voiceLogTail = safe(() => {
        const vlog = (globalThis as any).__sageVoiceLog;
        return vlog?.all ? vlog.all().slice(-50) : [];
    }, []);
    const logTail = safe(() => log.getLogs().slice(-FEEDBACK_LOG_TAIL_LINES), [] as string[]);
    const route = safe(
        () => (typeof window !== 'undefined' && window.location
            ? window.location.pathname + window.location.search + window.location.hash
            : null),
        null,
    );
    const appVersion = safe(
        () => (Constants.expoConfig?.version ?? (Constants as any).nativeAppVersion ?? null) as string | null,
        null,
    );
    const viewport = safe(
        () => (typeof window !== 'undefined'
            ? { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1 }
            : null),
        null,
    );

    return {
        workspace,
        focusedSessionId: focusedSessionIdFrom(workspace),
        route,
        realtimeStatus,
        voiceLogTail,
        logTail,
        appVersion,
        platform: Platform.OS,
        viewport,
        capturedAt: Date.now(),
    };
}

export async function captureScreenshot(): Promise<string | null> {
    if (Platform.OS !== 'web') {
        try {
            const { captureScreen } = await import('react-native-view-shot');
            const uri = await captureScreen({ format: 'png', result: 'data-uri', quality: 0.9 });
            return typeof uri === 'string' ? uri : null;
        } catch {
            return null;
        }
    }
    if (typeof document === 'undefined') return null;
    try {
        const { toPng } = await import('html-to-image');
        const node = document.body;
        if (!node) return null;
        const png = toPng(node, { pixelRatio: 1, cacheBust: true });
        const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000));
        return await Promise.race([png, timeout]);
    } catch {
        return null;
    }
}
