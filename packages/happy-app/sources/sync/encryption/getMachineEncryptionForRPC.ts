import type { MachineEncryption } from './machineEncryption';

export interface MachineEncryptionSource {
    getMachineEncryption(machineId: string): MachineEncryption | null;
    waitForMachineEncryption(machineId: string, timeoutMs: number): Promise<MachineEncryption | null>;
}

export async function getMachineEncryptionForRPC(
    source: MachineEncryptionSource,
    machineId: string,
    timeoutMs: number,
): Promise<MachineEncryption> {
    const machineEncryption = source.getMachineEncryption(machineId)
        ?? await source.waitForMachineEncryption(machineId, timeoutMs);
    if (!machineEncryption) {
        throw new Error('Machine is still reconnecting. Try again shortly.');
    }
    return machineEncryption;
}
