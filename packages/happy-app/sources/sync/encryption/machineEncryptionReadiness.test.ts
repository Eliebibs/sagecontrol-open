import { describe, expect, it, vi } from 'vitest';

import { MachineEncryptionReadiness } from './machineEncryptionReadiness';

describe('machine encryption readiness', () => {
    it('resolves callers waiting for a reconnect fetch to restore the same machine', async () => {
        const readiness = new MachineEncryptionReadiness<object>();
        const restored = {};
        const waiting = readiness.wait('machine-1', () => null, 1_000);

        readiness.resolve('machine-1', restored);

        await expect(waiting).resolves.toBe(restored);
    });

    it('returns an already initialized machine immediately', async () => {
        const readiness = new MachineEncryptionReadiness<object>();
        const existing = {};

        await expect(readiness.wait('machine-1', () => existing, 1_000)).resolves.toBe(existing);
        expect(readiness.pendingCount()).toBe(0);
    });

    it('times out and removes its waiter when the machine is permanently missing', async () => {
        vi.useFakeTimers();
        const readiness = new MachineEncryptionReadiness<object>();
        const waiting = readiness.wait('deleted-machine', () => null, 1_000);

        await vi.advanceTimersByTimeAsync(1_000);

        await expect(waiting).resolves.toBeNull();
        expect(readiness.pendingCount()).toBe(0);
        vi.useRealTimers();
    });
});
