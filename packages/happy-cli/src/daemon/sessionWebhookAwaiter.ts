import type { SpawnSessionResult } from '@/modules/common/registerCommonHandlers';

import type { TrackedSession } from './types';

export type SessionWebhookAwaiter = (session: TrackedSession | undefined) => void;

type WaitForSessionWebhookOptions = {
  pid: number;
  awaiters: Map<number, SessionWebhookAwaiter>;
  timeoutMs: number;
  timeoutMessage: string;
  exitMessage?: string;
  onTimeout: () => void | Promise<void>;
};

export function waitForSessionWebhook({
  pid,
  awaiters,
  timeoutMs,
  timeoutMessage,
  exitMessage = `Session process ${pid} exited before its webhook`,
  onTimeout,
}: WaitForSessionWebhookOptions): Promise<SpawnSessionResult> {
  if (awaiters.has(pid)) {
    return Promise.resolve({
      type: 'error',
      errorMessage: `A session webhook waiter already exists for PID ${pid}`,
    });
  }
  return new Promise((resolve) => {
    let settled = false;

    const timeout = setTimeout(async () => {
      if (settled) return;
      settled = true;
      awaiters.delete(pid);
      try { await onTimeout(); } catch {  }
      resolve({ type: 'error', errorMessage: timeoutMessage });
    }, timeoutMs);
    timeout.unref?.();

    awaiters.set(pid, (completedSession) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      awaiters.delete(pid);
      if (!completedSession) {
        resolve({ type: 'error', errorMessage: exitMessage });
        return;
      }
      resolve({
        type: 'success',
        sessionId: completedSession.happySessionId!,
      });
    });
  });
}
