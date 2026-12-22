import { describe, expect, it } from 'vitest';

import type { AgentState, DecryptedMessage, MachineMetadata, Metadata } from '../storageTypes';
import { EncryptionCache } from './encryptionCache';

describe('EncryptionCache retention', () => {
    it('keeps one current snapshot per entity after thousands of updates', () => {
        const cache = new EncryptionCache();
        for (let version = 0; version < 2_000; version++) {
            cache.setCachedDaemonState('host', version, { version, agents: [{ digest: `update-${version}` }] });
            cache.setCachedMachineMetadata('host', version, { host: `host-${version}` } as MachineMetadata);
            cache.setCachedAgentState('session', version, { controlledByUser: version % 2 === 0 });
            cache.setCachedMetadata('session', version, { path: `path-${version}` } as Metadata);
        }

        expect(cache.getStats()).toEqual({
            daemonStates: 1, machineMetadata: 1, agentStates: 1, metadata: 1,
            messages: 0, totalEntries: 4,
        });
        expect(cache.getCachedDaemonState('host', 1_999)).toMatchObject({ version: 1_999 });
        expect(cache.getCachedDaemonState('host', 1_998)).toBeUndefined();
        expect(cache.getCachedMachineMetadata('host', 1_998)).toBeNull();
        expect(cache.getCachedAgentState('session', 1_998)).toBeNull();
        expect(cache.getCachedMetadata('session', 1_998)).toBeNull();
    });

    it('does not let a late decryption displace the current version', () => {
        const cache = new EncryptionCache();
        const latest = { agents: [{ id: 'latest' }] };
        cache.setCachedDaemonState('host', 9, latest);
        cache.setCachedDaemonState('host', 8, { agents: [] });
        expect(cache.getCachedDaemonState('host', 9)).toBe(latest);
        expect(cache.getCachedDaemonState('host', 8)).toBeUndefined();
        expect(cache.getStats().daemonStates).toBe(1);
    });

    it('caches null daemon state and independently clears machines and sessions', () => {
        const cache = new EncryptionCache();
        cache.setCachedDaemonState('host', 1, null);
        cache.setCachedDaemonState('other-host', 1, {});
        cache.setCachedMachineMetadata('host', 1, {} as MachineMetadata);
        cache.setCachedAgentState('session', 1, {} as AgentState);
        cache.setCachedMetadata('session', 1, {} as Metadata);
        cache.setCachedMessage('message', {} as DecryptedMessage);
        expect(cache.getCachedDaemonState('host', 1)).toBeNull();

        cache.clearMachineCache('host');
        cache.clearSessionCache('session');
        expect(cache.getStats()).toEqual({
            daemonStates: 1, machineMetadata: 0, agentStates: 0, metadata: 0,
            messages: 1, totalEntries: 2,
        });
        cache.clearAll();
        expect(cache.getStats().totalEntries).toBe(0);
    });

    it('bounds the number of entities and preserves recently read entries', () => {
        const cache = new EncryptionCache();
        for (let index = 0; index < 500; index++) {
            cache.setCachedDaemonState(`host-${index}`, 1, { index });
        }
        cache.getCachedDaemonState('host-0', 1);
        cache.setCachedDaemonState('host-500', 1, {});
        expect(cache.getStats().daemonStates).toBe(500);
        expect(cache.getCachedDaemonState('host-0', 1)).toEqual({ index: 0 });
        expect(cache.getCachedDaemonState('host-1', 1)).toBeUndefined();
    });

    it('bounds immutable messages and refreshes their access order', () => {
        const cache = new EncryptionCache();
        const first = { id: 'message-0' } as DecryptedMessage;
        cache.setCachedMessage(first.id, first);
        for (let index = 1; index < 1_000; index++) {
            cache.setCachedMessage(`message-${index}`, { id: `message-${index}` } as DecryptedMessage);
        }
        expect(cache.getCachedMessage(first.id)).toBe(first);
        cache.setCachedMessage('message-1000', { id: 'message-1000' } as DecryptedMessage);
        expect(cache.getCachedMessage('message-1')).toBeNull();
        expect(cache.getCachedMessage(first.id)).toBe(first);
        expect(cache.getStats().messages).toBe(1_000);
    });
});
