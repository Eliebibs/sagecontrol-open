import type { AgentState, DecryptedMessage, MachineMetadata, Metadata } from '../storageTypes';
import { LatestVersionCache } from './latest-version-cache';

export class EncryptionCache {
    private readonly agentStateCache = new LatestVersionCache<AgentState>(1000);
    private readonly metadataCache = new LatestVersionCache<Metadata>(1000);
    private readonly machineMetadataCache = new LatestVersionCache<MachineMetadata>(500);
    private readonly daemonStateCache = new LatestVersionCache<unknown>(500);
    private readonly messageCache = new Map<string, DecryptedMessage>();
    private readonly maxMessages = 1000;

    getCachedAgentState(sessionId: string, version: number): AgentState | null {
        return this.agentStateCache.get(sessionId, version) ?? null;
    }

    setCachedAgentState(sessionId: string, version: number, data: AgentState): void {
        this.agentStateCache.set(sessionId, version, data);
    }

    getCachedMetadata(sessionId: string, version: number): Metadata | null {
        return this.metadataCache.get(sessionId, version) ?? null;
    }

    setCachedMetadata(sessionId: string, version: number, data: Metadata): void {
        this.metadataCache.set(sessionId, version, data);
    }

    getCachedMessage(messageId: string): DecryptedMessage | null {
        const message = this.messageCache.get(messageId);
        if (!message) return null;
        this.messageCache.delete(messageId);
        this.messageCache.set(messageId, message);
        return message;
    }

    setCachedMessage(messageId: string, data: DecryptedMessage): void {
        this.messageCache.delete(messageId);
        this.messageCache.set(messageId, data);
        if (this.messageCache.size > this.maxMessages) {
            this.messageCache.delete(this.messageCache.keys().next().value!);
        }
    }

    getCachedMachineMetadata(machineId: string, version: number): MachineMetadata | null {
        return this.machineMetadataCache.get(machineId, version) ?? null;
    }

    setCachedMachineMetadata(machineId: string, version: number, data: MachineMetadata): void {
        this.machineMetadataCache.set(machineId, version, data);
    }

    getCachedDaemonState(machineId: string, version: number): unknown {
        return this.daemonStateCache.get(machineId, version);
    }

    setCachedDaemonState(machineId: string, version: number, data: unknown): void {
        this.daemonStateCache.set(machineId, version, data);
    }

    clearMachineCache(machineId: string): void {
        this.machineMetadataCache.delete(machineId);
        this.daemonStateCache.delete(machineId);
    }

    clearSessionCache(sessionId: string): void {
        this.agentStateCache.delete(sessionId);
        this.metadataCache.delete(sessionId);
    }

    clearAll(): void {
        this.agentStateCache.clear();
        this.metadataCache.clear();
        this.messageCache.clear();
        this.machineMetadataCache.clear();
        this.daemonStateCache.clear();
    }

    getStats() {
        return {
            agentStates: this.agentStateCache.size,
            metadata: this.metadataCache.size,
            messages: this.messageCache.size,
            machineMetadata: this.machineMetadataCache.size,
            daemonStates: this.daemonStateCache.size,
            totalEntries: this.agentStateCache.size + this.metadataCache.size + this.messageCache.size +
                         this.machineMetadataCache.size + this.daemonStateCache.size,
        };
    }
}
