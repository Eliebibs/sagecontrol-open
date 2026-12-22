import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { join, normalize } from 'node:path';

import { decodeBase64 } from '@/api/encryption';
import type { MachineMetadata } from '@/api/types';
import type { PersistedSession } from '@/persistence';

import type { SessionEncryptionData, TrackedSession } from './types';

const SESSION_COMMAND_PATTERN = /(?:^|\s)(?:claude|codex|gemini|openclaw|agy|acp|opencode)(?:\s|$)/;

export function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function canonicalPath(value: string): string {
  try {
    return realpathSync.native(value);
  } catch {
    return normalize(value);
  }
}

function readProcessCommand(pid: number): string | null {
  try {
    if (process.platform === 'linux') {
      return readFileSync(`/proc/${pid}/cmdline`, 'utf8').replace(/\0/g, ' ').trim();
    }
    if (process.platform === 'win32') {
      return execFileSync('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `(Get-CimInstance Win32_Process -Filter "ProcessId = ${pid}").CommandLine`,
      ], { encoding: 'utf8', timeout: 2000 }).trim();
    }
    return execFileSync('/bin/ps', ['-p', String(pid), '-o', 'command='], {
      encoding: 'utf8',
      timeout: 2000,
    }).trim();
  } catch {
    return null;
  }
}

function readProcessHappyHome(pid: number): string | null {
  try {
    if (process.platform === 'linux') {
      const entry = readFileSync(`/proc/${pid}/environ`, 'utf8')
        .split('\0')
        .find((value) => value.startsWith('HAPPY_HOME_DIR='));
      return entry?.slice('HAPPY_HOME_DIR='.length) ?? null;
    }
    if (process.platform === 'win32') {
      return null;
    }
    const commandAndEnvironment = execFileSync('/bin/ps', [
      'eww', '-p', String(pid), '-o', 'command=',
    ], { encoding: 'utf8', timeout: 2000 });
    const match = commandAndEnvironment.match(/(?:^|\s)HAPPY_HOME_DIR=([^\s]+)/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

function readProcessStartToken(pid: number): string | null {
  try {
    if (process.platform === 'linux') {
      const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
      const afterName = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
      const startTicks = afterName[19];
      const bootId = readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();
      return startTicks && bootId ? `linux:${bootId}:${startTicks}` : null;
    }
    if (process.platform === 'win32') {
      const creationDate = execFileSync('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `(Get-CimInstance Win32_Process -Filter "ProcessId = ${pid}").CreationDate.ToFileTimeUtc()`,
      ], { encoding: 'utf8', timeout: 2000 }).trim();
      return creationDate ? `win32:${creationDate}` : null;
    }
    const startTime = execFileSync('/bin/ps', ['-p', String(pid), '-o', 'lstart='], {
      encoding: 'utf8',
      env: { ...process.env, LC_ALL: 'C' },
      timeout: 2000,
    }).trim().replace(/\s+/g, ' ');
    return startTime ? `${process.platform}:${startTime}` : null;
  } catch {
    return null;
  }
}

export function captureProcessStartToken(pid: number): string | null {
  return readProcessStartToken(pid);
}

export function commandBelongsToHappySession(command: string, metadata: PersistedSession['metadata']): boolean {
  const rawEntrypoint = join(metadata.happyLibDir, 'dist', 'index.mjs');
  const expectedEntrypoint = canonicalPath(join(metadata.happyLibDir, 'dist', 'index.mjs'));
  const normalizedCommand = command.replaceAll('\\', '/');
  const normalizedEntrypoint = expectedEntrypoint.replaceAll('\\', '/');
  const normalizedRawEntrypoint = rawEntrypoint.replaceAll('\\', '/');
  const entrypoint = [normalizedEntrypoint, normalizedRawEntrypoint].find(path =>
    normalizedCommand.includes(path + ' ') || normalizedCommand.endsWith(path));
  if (!entrypoint) return false;
  const args = normalizedCommand.slice(normalizedCommand.indexOf(entrypoint) + entrypoint.length).trim();
  const legacyDefaultClaude = /^(?:--yolo(?:\s+--model\s+\S+)?)?$/.test(args);
  return SESSION_COMMAND_PATTERN.test(args) || legacyDefaultClaude;
}

function captureDarwinHappySessionIdentity(
  pid: number,
  metadata: PersistedSession['metadata'],
): NonNullable<PersistedSession['processIdentity']> | null {
  try {
    const output = execFileSync('/bin/ps', [
      'eww', '-p', String(pid), '-o', 'lstart=,command=',
    ], {
      encoding: 'utf8',
      env: { ...process.env, LC_ALL: 'C' },
      timeout: 2000,
    }).trim();
    const startTime = output.slice(0, 24).trim().replace(/\s+/g, ' ');
    const commandAndEnvironment = output.slice(24).trim();
    const command = commandAndEnvironment.split(/\s+[A-Z_][A-Z0-9_]*=/, 1)[0];
    const homeMatch = commandAndEnvironment.match(/(?:^|\s)HAPPY_HOME_DIR=([^\s]+)/);
    if (!startTime || !homeMatch || !commandBelongsToHappySession(command, metadata)) return null;
    if (canonicalPath(homeMatch[1]) !== canonicalPath(metadata.happyHomeDir)) return null;
    return { pid, startToken: `darwin:${startTime}` };
  } catch {
    return null;
  }
}

export function captureHappySessionProcessIdentity(
  pid: number,
  metadata: PersistedSession['metadata'],
): NonNullable<PersistedSession['processIdentity']> | null {
  if (process.platform === 'darwin') return captureDarwinHappySessionIdentity(pid, metadata);
  if (!isPidAlive(pid)) return null;
  const command = readProcessCommand(pid);
  if (!command || !commandBelongsToHappySession(command, metadata)) return null;

  const processHappyHome = readProcessHappyHome(pid);
  if (process.platform !== 'win32') {
    if (!processHappyHome) return null;
    if (canonicalPath(processHappyHome) !== canonicalPath(metadata.happyHomeDir)) return null;
  }

  const startToken = readProcessStartToken(pid);
  return startToken ? { pid, startToken } : null;
}

export function isHappySessionProcess(
  pid: number,
  metadata: PersistedSession['metadata'],
  expectedIdentity?: PersistedSession['processIdentity'],
): boolean {
  const currentIdentity = captureHappySessionProcessIdentity(pid, metadata);
  if (!currentIdentity) return false;
  if (!expectedIdentity) return false;
  return expectedIdentity.pid === currentIdentity.pid
    && expectedIdentity.startToken === currentIdentity.startToken;
}

function encryptionFromPersisted(session: PersistedSession): SessionEncryptionData {
  return {
    encryptionKey: decodeBase64(session.encryptionKey),
    encryptionVariant: session.encryptionVariant,
    seq: session.seq,
    metadataVersion: session.metadataVersion,
    agentStateVersion: session.agentStateVersion,
  };
}

function belongsToThisMachine(session: PersistedSession, machineId: string, machineMetadata: MachineMetadata): boolean {
  const metadata = session.metadata;
  if (metadata.machineId) return metadata.machineId === machineId;

  return metadata.host === machineMetadata.host
    && metadata.homeDir === machineMetadata.homeDir
    && metadata.happyHomeDir === machineMetadata.happyHomeDir;
}

export type PersistedSessionTracking = {
  live: Map<number, TrackedSession>;
  finished: Map<string, TrackedSession>;
  adopted: number;
};

export function loadPersistedSessionTracking(
  persisted: Record<string, PersistedSession>,
  options: {
    machineId: string;
    machineMetadata: MachineMetadata;
    isProcessMatch?: (
      pid: number,
      metadata: PersistedSession['metadata'],
      identity?: PersistedSession['processIdentity'],
    ) => boolean;
  },
): PersistedSessionTracking {
  const live = new Map<number, TrackedSession>();
  const finished = new Map<string, TrackedSession>();
  const isProcessMatch = options.isProcessMatch ?? isHappySessionProcess;
  const pidClaimCounts = new Map<number, number>();
  for (const session of Object.values(persisted)) {
    const pid = session.metadata.hostPid;
    if (pid) pidClaimCounts.set(pid, (pidClaimCounts.get(pid) ?? 0) + 1);
  }
  let adopted = 0;

  for (const [id, session] of Object.entries(persisted)) {
    const pid = session.metadata.hostPid;
    const tracked: TrackedSession = {
      startedBy: 'persisted',
      happySessionId: id,
      happySessionMetadataFromLocalWebhook: session.metadata,
      encryption: encryptionFromPersisted(session),
      processIdentity: session.processIdentity,
      pid: 0,
    };

    if (
      pid
      && pidClaimCounts.get(pid) === 1
      && belongsToThisMachine(session, options.machineId, options.machineMetadata)
      && isProcessMatch(pid, session.metadata, session.processIdentity)
      && !live.has(pid)
    ) {
      live.set(pid, {
        ...tracked,
        startedBy: session.metadata.startedBy === 'daemon' ? 'daemon-adopted' : 'persisted-live',
        pid,
      });
      adopted += 1;
      continue;
    }

    finished.set(id, tracked);
  }

  return { live, finished, adopted };
}

export function retireTrackedSession(
  pid: number,
  deps: {
    live: Map<number, TrackedSession>;
    finished: Map<string, TrackedSession>;
    markStopped: (sessionId: string) => void;
    onRetire?: (session: TrackedSession) => void;
  },
): void {
  const session = deps.live.get(pid);
  if (!session) return;
  deps.onRetire?.(session);
  if (session.happySessionId && session.encryption) {
    deps.finished.set(session.happySessionId, session);
  }
  if (session.happySessionId) {
    try { deps.markStopped(session.happySessionId); } catch {  }
  }
  deps.live.delete(pid);
}

export function liveSessionOwner(
  persisted: PersistedSession | undefined,
  claimingPid: number,
  isProcessMatch: (
    pid: number,
    metadata: PersistedSession['metadata'],
    identity?: PersistedSession['processIdentity'],
  ) => boolean = isHappySessionProcess,
): PersistedSession['processIdentity'] | undefined {
  const identity = persisted?.processIdentity;
  if (!identity || identity.pid === claimingPid) return undefined;
  if (!isProcessMatch(identity.pid, persisted.metadata, identity)) return undefined;

  return identity;
}

export function modelForResume(known: {
  requested?: string | null;
  picked?: string | null;
  startedWith?: string | null;
  lastReported?: string | null;
}): string | undefined {
  return [known.requested, known.picked, known.startedWith, known.lastReported]
    .find((model) => !!model && model !== 'default') ?? undefined;
}

export function activeSessionResumeResult(
  session: TrackedSession | undefined,
  isProcessMatch: (
    pid: number,
    metadata: PersistedSession['metadata'],
    identity?: PersistedSession['processIdentity'],
  ) => boolean = isHappySessionProcess,
) {
  const metadata = session?.happySessionMetadataFromLocalWebhook;
  if (!session?.happySessionId || !session.pid || !metadata) return undefined;
  if (!isProcessMatch(session.pid, metadata, session.processIdentity)) return undefined;

  return {
    type: 'success' as const,
    sessionId: session.happySessionId,
  };
}
