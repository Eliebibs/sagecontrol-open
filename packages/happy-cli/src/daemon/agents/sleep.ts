import { execFile } from 'node:child_process';
import { basename } from 'node:path';
import { io } from 'socket.io-client';
import { configuration } from '@/configuration';
import { decodeBase64, decrypt } from '@/api/encryption';
import { logger } from '@/ui/logger';
import type { SessionEncryption } from '../loops/inject';

export const DEFAULT_SLEEP_AFTER_MS = 75 * 60_000;

const KEEPALIVE_FRESH_MS = 30_000;
const SHELLS = new Set(['zsh', 'bash', 'sh', 'dash', 'fish']);

type Observation = { busyAt: number; seenAt: number; thinking: boolean };

export function observe(prev: Observation | undefined, thinking: boolean, now: number): Observation {
  const continuous = !!prev && now - prev.seenAt < KEEPALIVE_FRESH_MS;
  return { thinking, seenAt: now, busyAt: thinking || !continuous ? now : prev!.busyAt };
}

export function idleSessions(
  now: number,
  idleMs: number,
  candidates: { sessionId: string; pid: number }[],
  seen: ReadonlyMap<string, Observation>,
): { sessionId: string; pid: number }[] {
  return candidates.filter(({ sessionId }) => {
    const o = seen.get(sessionId);
    return !!o && !o.thinking && now - o.seenAt < KEEPALIVE_FRESH_MS && now - o.busyAt > idleMs;
  });
}

export function pidsWithShellDescendants(psOutput: string, roots: number[]): Set<number> {
  const children = new Map<number, { pid: number; comm: string }[]>();
  for (const line of psOutput.split('\n')) {
    const m = line.match(/^\s*(\d+)\s+(\d+)\s+(.+)$/);
    if (!m) continue;
    const ppid = Number(m[2]);
    children.set(ppid, [...(children.get(ppid) ?? []), { pid: Number(m[1]), comm: basename(m[3].trim()).replace(/^-/, '') }]);
  }
  const hasShell = (pid: number): boolean =>
    (children.get(pid) ?? []).some((c) => SHELLS.has(c.comm) || hasShell(c.pid));
  return new Set(roots.filter(hasShell));
}

export function startFleetSleeper(deps: {
  token: string;
  idleMs: number;
  sleepable: () => { sessionId: string; pid: number }[];
  dormantEncryption: (sessionId: string) => SessionEncryption | undefined;
  sleep: (sessionId: string) => void;
  wake: (sessionId: string) => Promise<{ ok: boolean; error?: string }>;
}): { tick: () => void; stop: () => void } {
  const seen = new Map<string, Observation>();

  const ear = io(configuration.serverUrl.replace(/^http/, 'ws'), {
    transports: ['websocket'],
    auth: { token: deps.token, clientType: 'user-scoped' as const, happyClient: `cli-daemon-fleet/${configuration.currentCliVersion}` },
    path: '/v1/updates',
  });
  ear.on('disconnect', () => seen.clear());

  ear.on('ephemeral', (e: { type?: string; id?: string; thinking?: boolean }) => {
    if (e?.type !== 'activity' || !e.id) return;
    seen.set(e.id, observe(seen.get(e.id), !!e.thinking, Date.now()));
  });

  ear.on('update', (u: { body?: { t?: string; sid?: string; message?: { content?: { t?: string; c?: string } } } }) => {
    const body = u?.body;
    if (body?.t !== 'new-message' || !body.sid || body.message?.content?.t !== 'encrypted' || !body.message.content.c) return;
    const known = seen.get(body.sid);
    if (known) seen.set(body.sid, { ...known, busyAt: Date.now() });
    const encryption = deps.dormantEncryption(body.sid);
    if (!encryption) return;
    const message = decrypt(encryption.encryptionKey, encryption.encryptionVariant, decodeBase64(body.message.content.c)) as { role?: string } | null;
    if (message?.role !== 'user') return;
    const sessionId = body.sid;
    logger.debug(`[FLEET] Message for dormant session ${sessionId} — waking`);
    deps.wake(sessionId)
      .then((r) => logger.debug(`[FLEET] Wake of ${sessionId}: ${r.ok ? 'ok' : r.error}`))
      .catch((error) => logger.debug(`[FLEET] Wake of ${sessionId} threw:`, error));
  });

  const tick = () => {
    if (deps.idleMs <= 0) return;
    const idle = idleSessions(Date.now(), deps.idleMs, deps.sleepable(), seen);
    if (idle.length === 0) return;
    execFile('ps', ['-axo', 'pid=,ppid=,comm='], { maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => {
      if (error) return logger.debug('[FLEET] ps failed; nobody sleeps this tick:', error);
      const working = pidsWithShellDescendants(stdout, idle.map((s) => s.pid));
      for (const { sessionId, pid } of idle) {
        if (working.has(pid)) continue;
        logger.debug(`[FLEET] Session ${sessionId} idle past ${Math.round(deps.idleMs / 60_000)}m — sleeping`);
        seen.delete(sessionId);
        deps.sleep(sessionId);
      }
    });
  };

  return { tick, stop: () => { ear.close(); } };
}
