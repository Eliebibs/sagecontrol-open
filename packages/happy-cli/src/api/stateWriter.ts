import { logger } from '@/ui/logger';

export type StateAnswer = { result: 'success' | 'version-mismatch'; version: number };

const MAX_CONFLICTS_IN_A_ROW = 5;

export function createStateWriter(deps: {
    connected: () => boolean;
    snapshot: () => string;
    send: (snapshot: string, expectedVersion: number) => Promise<StateAnswer>;
    version: () => number;
    accepted: (version: number, snapshot: string) => void;
    minGapMs: number;
    retryMs: number;
    sleep?: (ms: number) => Promise<void>;
    now?: () => number;
}): { request: () => Promise<void> } {
    const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
    const now = deps.now ?? Date.now;
    let dirty = false;
    let running: Promise<void> | null = null;
    let lastAccepted: string | null = null;
    let lastSendAt = Number.NEGATIVE_INFINITY;
    let retry: ReturnType<typeof setTimeout> | null = null;

    const run = async (): Promise<void> => {
        let conflicts = 0;
        while (dirty && deps.connected()) {
            const wait = lastSendAt + deps.minGapMs - now();
            if (wait > 0) await sleep(wait);
            if (!deps.connected()) return;

            dirty = false;
            const snapshot = deps.snapshot();
            if (snapshot === lastAccepted) continue;
            lastSendAt = now();
            let answer: StateAnswer;
            try {
                answer = await deps.send(snapshot, deps.version());
            } catch (error) {
                dirty = true;
                logger.debug('[STATE] send failed:', error instanceof Error ? error.message : error);
                if (deps.connected() && !retry) {
                    retry = setTimeout(() => { retry = null; void request(); }, deps.retryMs);
                    retry.unref?.();
                }
                return;
            }
            if (answer.result === 'success') {
                conflicts = 0;
                lastAccepted = snapshot;
                deps.accepted(answer.version, snapshot);
                continue;
            }
            deps.accepted(answer.version, lastAccepted ?? '');
            dirty = true;
            if (++conflicts >= MAX_CONFLICTS_IN_A_ROW) {
                logger.debug(`[STATE] ${conflicts} version conflicts in a row; another writer owns this state. Giving up until the next change.`);
                return;
            }
        }
    };

    const request = (): Promise<void> => {
        dirty = true;
        running ??= run().finally(() => { running = null; });
        return running;
    };
    return { request };
}
