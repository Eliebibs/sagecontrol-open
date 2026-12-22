import { describe, it, expect, vi } from 'vitest';

function makeRefreshFleet(deps: {
    refreshMachines: () => Promise<void>;
    invalidateAndAwait: () => Promise<void>;
    onMachinesError?: (e: unknown) => void;
}) {
    return async () => {
        deps.refreshMachines().catch((e) => deps.onMachinesError?.(e));
        await deps.invalidateAndAwait();
    };
}

describe('refreshFleet', () => {
    it('refreshes machines as well as sessions', async () => {
        const refreshMachines = vi.fn(async () => {});
        const invalidateAndAwait = vi.fn(async () => {});

        await makeRefreshFleet({ refreshMachines, invalidateAndAwait })();

        expect(refreshMachines).toHaveBeenCalledTimes(1);
        expect(invalidateAndAwait).toHaveBeenCalledTimes(1);
    });

    it('does not resolve until the session fetch has finished', async () => {
        let releaseSessions: (() => void) | null = null;
        const sessionsDone = new Promise<void>((resolve) => { releaseSessions = resolve; });

        let settled = false;
        const promise = makeRefreshFleet({
            refreshMachines: async () => {},
            invalidateAndAwait: () => sessionsDone,
        })().then(() => { settled = true; });

        await Promise.resolve();
        await Promise.resolve();
        expect(settled).toBe(false);

        releaseSessions!();
        await promise;
        expect(settled).toBe(true);
    });

    it('handles a machines-refresh failure instead of leaking an unhandled rejection', async () => {
        const invalidateAndAwait = vi.fn(async () => {});
        const onMachinesError = vi.fn();
        const refreshFleet = makeRefreshFleet({
            refreshMachines: async () => { throw new Error('machines offline'); },
            invalidateAndAwait,
            onMachinesError,
        });

        await expect(refreshFleet()).resolves.toBeUndefined();
        await Promise.resolve();
        expect(onMachinesError).toHaveBeenCalledTimes(1);
        expect(invalidateAndAwait).toHaveBeenCalledTimes(1);
    });
});
