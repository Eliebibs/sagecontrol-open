import { storage } from '@/sync/storage';
import { sync } from '@/sync/sync';
import { sessionAbort } from '@/sync/ops';
import { useSyncExternalStore } from 'react';

type Status = { ok: boolean; id?: string; state?: string; digest?: string; error?: string };
const running = new Map<string, Promise<string>>();
const labels = new Map<string, string>();
const listeners = new Set<() => void>();
function setLabel(sessionId: string, label?: string): void {
    if (label) labels.set(sessionId, label); else labels.delete(sessionId);
    listeners.forEach((listener) => listener());
}
export function useProviderSwitchLabel(sessionId: string): string | undefined {
    return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
        () => labels.get(sessionId), () => undefined);
}
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 500));

export function switchProviderInPlace(machineId: string, sessionId: string, provider: 'claude' | 'codex'): Promise<string> {
    const pending = running.get(sessionId);
    if (pending) return pending;
    setLabel(sessionId, `Preparing ${provider === 'codex' ? 'Codex' : 'Claude'} context…`);
    const task = performSwitch(machineId, sessionId, provider).finally(() => {
        running.delete(sessionId); setLabel(sessionId);
    });
    running.set(sessionId, task);
    return task;
}

async function performSwitch(machineId: string, sessionId: string, provider: 'claude' | 'codex'): Promise<string> {
    const { apiSocket } = await import('@/sync/apiSocket');
    if (storage.getState().sessions[sessionId]?.thinking) {
        await sessionAbort(sessionId);
        const deadline = Date.now() + 30_000;
        while (storage.getState().sessions[sessionId]?.thinking) {
            if (Date.now() > deadline) throw new Error('The current turn is still stopping. Retry when it finishes.');
            await pause();
        }
    }
    let status: Status;
    try {
        status = await apiSocket.machineRPC<Status, { sessionId: string; provider: string }>(machineId, 'provider-switch', { sessionId, provider });
    } catch (error) {
        throw new Error(`The host could not start a seamless provider switch. It needs a daemon with provider-switch support. ${error instanceof Error ? error.message : ''}`);
    }
    const deadline = Date.now() + 15 * 60_000;
    while (status.ok && status.state !== 'ready') {
        if (Date.now() > deadline) throw new Error('Provider switch is still running on the host. Reopen this chat to check its state.');
        await pause();
        status = await apiSocket.machineRPC<Status, { sessionId: string }>(machineId, 'provider-switch-status', { sessionId });
        if (status.state === 'starting') setLabel(sessionId, `Starting ${provider === 'codex' ? 'Codex' : 'Claude'}…`);
    }
    if (!status.ok) throw new Error(status.error || 'Provider switch failed');
    await sync.refreshSessions();
    if (status.digest) {
        const receipt = await apiSocket.sessionRPC<{ digest: string; provider: string }, Record<string, never>>(sessionId, 'provider-context-ready', {});
        if (receipt.digest !== status.digest || receipt.provider !== provider) throw new Error('The new runtime has not confirmed the expected context');
    }
    storage.getState().updateSessionAgentModes(sessionId, { modelMode: null, effortLevel: null, permissionMode: null });
    return sessionId;
}
