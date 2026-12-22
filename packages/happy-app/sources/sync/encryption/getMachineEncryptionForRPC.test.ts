import { describe, expect, it, vi } from 'vitest';

import { getMachineEncryptionForRPC, type MachineEncryptionSource } from './getMachineEncryptionForRPC';

const machineEncryption = {} as any;

describe('getMachineEncryptionForRPC', () => {
    it('waits for startup machine sync and then proceeds', async () => {
        const source: MachineEncryptionSource = {
            getMachineEncryption: vi.fn(() => null),
            waitForMachineEncryption: vi.fn(async () => machineEncryption),
        };

        await expect(getMachineEncryptionForRPC(source, 'machine-1', 15_000))
            .resolves.toBe(machineEncryption);
        expect(source.waitForMachineEncryption).toHaveBeenCalledWith('machine-1', 15_000);
    });

    it('uses an initialized key without waiting', async () => {
        const source: MachineEncryptionSource = {
            getMachineEncryption: vi.fn(() => machineEncryption),
            waitForMachineEncryption: vi.fn(),
        };

        await expect(getMachineEncryptionForRPC(source, 'machine-1', 15_000))
            .resolves.toBe(machineEncryption);
        expect(source.waitForMachineEncryption).not.toHaveBeenCalled();
    });

    it('returns a recoverable message after the bounded wait expires', async () => {
        const source: MachineEncryptionSource = {
            getMachineEncryption: vi.fn(() => null),
            waitForMachineEncryption: vi.fn(async () => null),
        };

        await expect(getMachineEncryptionForRPC(source, 'deleted-machine', 15_000))
            .rejects.toThrow('Machine is still reconnecting. Try again shortly.');
    });
});
