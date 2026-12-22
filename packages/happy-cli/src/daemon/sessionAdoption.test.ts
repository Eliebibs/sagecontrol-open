import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';

import { describe, expect, it } from 'vitest';
import { encodeBase64 } from '@/api/encryption';
import type { MachineMetadata, Metadata } from '@/api/types';
import type { PersistedSession } from '@/persistence';
import {
  activeSessionResumeResult,
  commandBelongsToHappySession,
  captureHappySessionProcessIdentity,
  isHappySessionProcess,
  liveSessionOwner,
  loadPersistedSessionTracking,
  retireTrackedSession,
  modelForResume,
} from './sessionAdoption';

const machineMetadata: MachineMetadata = {
  host: 'mac-mini',
  platform: 'darwin',
  happyCliVersion: '1.0.0',
  homeDir: '/Users/dev',
  happyHomeDir: '/Users/dev/.sagecontrol',
  happyLibDir: '/repo/packages/happy-cli',
  cliAvailability: {
    claude: true,
    codex: true,
    gemini: true,
    openclaw: true,
    detectedAt: 1,
  },
  resumeSupport: {
    rpcAvailable: true,
    requiresSameMachine: true,
    requiresHappyAgentAuth: true,
    happyAgentAuthenticated: true,
    detectedAt: 1,
  },
};

function metadata(overrides: Partial<Metadata> = {}): Metadata {
  return {
    path: '/repo',
    host: machineMetadata.host,
    homeDir: machineMetadata.homeDir,
    happyHomeDir: machineMetadata.happyHomeDir,
    happyLibDir: '/repo/packages/happy-cli',
    happyToolsDir: '/repo/packages/happy-cli/tools/unpacked',
    ...overrides,
  };
}

function persistedSession(overrides: Partial<PersistedSession> = {}): PersistedSession {
  return {
    encryptionKey: encodeBase64(new Uint8Array([1, 2, 3, 4])),
    encryptionVariant: 'legacy',
    seq: 1,
    metadataVersion: 1,
    agentStateVersion: 1,
    metadata: metadata(),
    savedAt: Date.now(),
    ...overrides,
  };
}

describe('persisted session adoption', () => {
  it('recognizes narrowly scoped legacy default-Claude launches, not daemon commands', () => {
    const entry = 'node /repo/packages/happy-cli/dist/index.mjs';
    for (const args of ['', ' --yolo', ' --yolo --model claude-fable-5[1m]', ' claude --yolo']) {
      expect(commandBelongsToHappySession(entry + args, metadata())).toBe(true);
    }
    for (const args of [' daemon start', ' --version', ' auth', ' --yolo --other', '.backup --yolo']) {
      expect(commandBelongsToHappySession(entry + args, metadata())).toBe(false);
    }
  });
  it('adopts live sessions that belong to this machine', () => {
    const tracking = loadPersistedSessionTracking(
      {
        alive: persistedSession({
          metadata: metadata({ machineId: 'machine-1', hostPid: 123, startedBy: 'daemon' }),
          processIdentity: { pid: 123, startToken: 'start-123' },
        }),
      },
      {
        machineId: 'machine-1',
        machineMetadata,
        isProcessMatch: (pid, _metadata, identity) => pid === 123 && identity?.startToken === 'start-123',
      },
    );

    expect(tracking.adopted).toBe(1);
    expect(tracking.live.get(123)?.happySessionId).toBe('alive');
    expect(tracking.live.get(123)?.startedBy).toBe('daemon-adopted');
    expect(tracking.finished.size).toBe(0);
  });

  it('keeps dead or foreign sessions resumable but not live', () => {
    const tracking = loadPersistedSessionTracking(
      {
        dead: persistedSession({ metadata: metadata({ machineId: 'machine-1', hostPid: 123 }) }),
        foreign: persistedSession({ metadata: metadata({ machineId: 'machine-2', hostPid: 456 }) }),
      },
      {
        machineId: 'machine-1',
        machineMetadata,
        isProcessMatch: (pid) => pid === 456,
      },
    );

    expect(tracking.adopted).toBe(0);
    expect(tracking.live.size).toBe(0);
    expect(tracking.finished.get('dead')?.pid).toBe(0);
    expect(tracking.finished.get('foreign')?.pid).toBe(0);
  });

  it('returns success immediately when asked to resume an already-live session', () => {
    expect(activeSessionResumeResult(
      {
        startedBy: 'daemon-adopted',
        happySessionId: 'session-1',
        happySessionMetadataFromLocalWebhook: metadata(),
        processIdentity: { pid: 123, startToken: 'start-123' },
        pid: 123,
      },
      (pid, _metadata, identity) => pid === 123 && identity?.startToken === 'start-123',
    )).toEqual({ type: 'success', sessionId: 'session-1' });
  });

  it('rejects an alive PID when its process birth identity was reused', () => {
    const tracking = loadPersistedSessionTracking(
      {
        reused: persistedSession({
          metadata: metadata({ machineId: 'machine-1', hostPid: 123 }),
          processIdentity: { pid: 123, startToken: 'old-process' },
        }),
      },
      {
        machineId: 'machine-1',
        machineMetadata,
        isProcessMatch: (_pid, _metadata, identity) => identity?.startToken === 'current-process',
      },
    );

    expect(tracking.adopted).toBe(0);
    expect(tracking.live.size).toBe(0);
    expect(tracking.finished.has('reused')).toBe(true);
  });

  it('keeps legacy records without a process identity resumable but never live', () => {
    const tracking = loadPersistedSessionTracking(
      {
        legacy: persistedSession({ metadata: metadata({ machineId: 'machine-1', hostPid: 123 }) }),
      },
      {
        machineId: 'machine-1',
        machineMetadata,
        isProcessMatch: (_pid, _metadata, identity) => Boolean(identity),
      },
    );

    expect(tracking.adopted).toBe(0);
    expect(tracking.finished.has('legacy')).toBe(true);
  });

  it('rejects every ambiguous persisted record for a shared PID', () => {
    const shared = persistedSession({
      metadata: metadata({ machineId: 'machine-1', hostPid: 123 }),
      processIdentity: { pid: 123, startToken: 'start-123' },
    });
    const tracking = loadPersistedSessionTracking(
      { first: shared, duplicate: shared },
      {
        machineId: 'machine-1',
        machineMetadata,
        isProcessMatch: () => true,
      },
    );

    expect(tracking.adopted).toBe(0);
    expect(tracking.live.size).toBe(0);
    expect(tracking.finished.size).toBe(2);
  });

  it('captures a real Happy process birth token and rejects a mismatched token', async () => {
    const happyLibDir = realpathSync.native(new URL('../..', import.meta.url).pathname);
    const happyHomeDir = realpathSync.native(new URL('../../../..', import.meta.url).pathname);
    const child = spawn(process.execPath, [
      '-e', 'setInterval(() => {}, 1000)',
      `${happyLibDir}/dist/index.mjs`, 'claude',
    ], {
      env: { ...process.env, HAPPY_HOME_DIR: happyHomeDir },
      stdio: 'ignore',
    });
    const processMetadata = metadata({ happyLibDir, happyHomeDir });

    try {
      await new Promise((resolve) => setTimeout(resolve, 100));
      const identity = captureHappySessionProcessIdentity(child.pid!, processMetadata);
      expect(identity?.pid).toBe(child.pid);
      expect(isHappySessionProcess(child.pid!, processMetadata, identity!)).toBe(true);
      expect(isHappySessionProcess(child.pid!, processMetadata, {
        pid: child.pid!,
        startToken: `${identity!.startToken}-reused`,
      })).toBe(false);
    } finally {
      try { process.kill(child.pid!, 'SIGKILL'); } catch {}
    }
  });
});

describe('live session owner detection', () => {
  const owned = persistedSession({
    metadata: metadata({ machineId: 'machine-1', hostPid: 111, startedBy: 'daemon' }),
    processIdentity: { pid: 111, startToken: 'start-111' },
  });

  it('reports the incumbent when a different live process already owns the session', () => {
    expect(liveSessionOwner(owned, 222, () => true)).toEqual({ pid: 111, startToken: 'start-111' });
  });

  it('allows the owner to re-report itself', () => {
    expect(liveSessionOwner(owned, 111, () => true)).toBeUndefined();
  });

  it('allows a claim when the recorded owner is gone', () => {
    expect(liveSessionOwner(owned, 222, () => false)).toBeUndefined();
  });

  it('allows a claim when the recorded PID was recycled by an unrelated process', () => {
    const identityCheck = (_pid: number, _meta: Metadata, identity?: PersistedSession['processIdentity']) =>
      identity?.startToken === 'start-111';
    const recycled = persistedSession({
      metadata: owned.metadata,
      processIdentity: { pid: 111, startToken: 'a-different-boot' },
    });

    expect(liveSessionOwner(recycled, 222, identityCheck)).toBeUndefined();
  });

  it('allows a claim when no prior owner was ever recorded', () => {
    const neverOwned = persistedSession({ metadata: metadata({ machineId: 'machine-1' }) });

    expect(liveSessionOwner(neverOwned, 222, () => true)).toBeUndefined();
    expect(liveSessionOwner(undefined, 222, () => true)).toBeUndefined();
  });
});

describe('retireTrackedSession', () => {
  const enc = { encryptionKey: new Uint8Array([1, 2, 3]), encryptionVariant: 'legacy' as const, seq: 0, metadataVersion: 0, agentStateVersion: 0 };
  const makeSession = (over: Partial<import('./types').TrackedSession> = {}): import('./types').TrackedSession => ({
    startedBy: 'happy directly - likely by user from terminal',
    happySessionId: 'sess-1',
    happySessionMetadataFromLocalWebhook: { path: '/Users/dev/projects/acme' } as Metadata,
    encryption: enc,
    pid: 4321,
    ...over,
  });

  it('preserves a dead session (id + encryption) into finished, marks it stopped, and drops the pid', () => {
    const live = new Map<number, import('./types').TrackedSession>();
    const finished = new Map<string, import('./types').TrackedSession>();
    const s = makeSession();
    live.set(s.pid, s);
    const stopped: string[] = [];
    retireTrackedSession(s.pid, { live, finished, markStopped: (id) => stopped.push(id) });
    expect(finished.get('sess-1')).toBe(s);
    expect(stopped).toEqual(['sess-1']);
    expect(live.has(s.pid)).toBe(false);
  });

  it('drops (does not preserve) a session with no encryption — it could never be resumed', () => {
    const live = new Map<number, import('./types').TrackedSession>();
    const finished = new Map<string, import('./types').TrackedSession>();
    const s = makeSession({ encryption: undefined });
    live.set(s.pid, s);
    const stopped: string[] = [];
    retireTrackedSession(s.pid, { live, finished, markStopped: (id) => stopped.push(id) });
    expect(finished.size).toBe(0);
    expect(stopped).toEqual(['sess-1']);
    expect(live.has(s.pid)).toBe(false);
  });

  it('is a no-op for an untracked pid', () => {
    const live = new Map<number, import('./types').TrackedSession>();
    const finished = new Map<string, import('./types').TrackedSession>();
    const stopped: string[] = [];
    retireTrackedSession(999, { live, finished, markStopped: (id) => stopped.push(id) });
    expect(finished.size).toBe(0);
    expect(stopped).toEqual([]);
  });
});

describe('modelForResume', () => {
  it('keeps the model the agent was started with when nobody says otherwise', () => {
    expect(modelForResume({ startedWith: 'claude-fable-5-2[1m]', lastReported: 'claude-opus-5[1m]' })).toBe('claude-fable-5-2[1m]');
  });
  it('lets a model picked in the app outrank the one it was started with, and an explicit request outrank both', () => {
    expect(modelForResume({ picked: 'claude-opus-5-5[1m]', startedWith: 'claude-fable-5-2[1m]' })).toBe('claude-opus-5-5[1m]');
    expect(modelForResume({ requested: 'claude-haiku-5-5', picked: 'claude-opus-5-5[1m]', startedWith: 'claude-fable-5-2[1m]' })).toBe('claude-haiku-5-5');
  });
  it('falls back to what the agent last reported running, and treats "default" as no pin', () => {
    expect(modelForResume({ picked: 'default', startedWith: null, lastReported: 'gpt-6-astra' })).toBe('gpt-6-astra');
    expect(modelForResume({ requested: null, picked: 'default' })).toBeUndefined();
  });
});
