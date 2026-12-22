import { spawn } from 'node:child_process';

import { describe, expect, it, vi } from 'vitest';

import type { TrackedSession } from './types';
import { killDaemonSessionTree } from './sessionProcessTree';
import { waitForSessionWebhook, type SessionWebhookAwaiter } from './sessionWebhookAwaiter';

describe('waitForSessionWebhook', () => {
  it('cleans up a launch that misses its webhook deadline exactly once', async () => {
    vi.useFakeTimers();
    try {
      const awaiters = new Map<number, SessionWebhookAwaiter>();
      const onTimeout = vi.fn();
      const result = waitForSessionWebhook({
        pid: 123,
        awaiters,
        timeoutMs: 15_000,
        timeoutMessage: 'timed out',
        onTimeout,
      });

      await vi.advanceTimersByTimeAsync(15_000);

      await expect(result).resolves.toEqual({ type: 'error', errorMessage: 'timed out' });
      expect(onTimeout).toHaveBeenCalledTimes(1);
      expect(awaiters.has(123)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not clean up after a successful webhook', async () => {
    vi.useFakeTimers();
    try {
      const awaiters = new Map<number, SessionWebhookAwaiter>();
      const onTimeout = vi.fn();
      const result = waitForSessionWebhook({
        pid: 123,
        awaiters,
        timeoutMs: 15_000,
        timeoutMessage: 'timed out',
        onTimeout,
      });

      awaiters.get(123)?.({
        startedBy: 'daemon',
        pid: 123,
        happySessionId: 'session-1',
      } satisfies TrackedSession);
      await vi.advanceTimersByTimeAsync(15_000);

      await expect(result).resolves.toEqual({ type: 'success', sessionId: 'session-1' });
      expect(onTimeout).not.toHaveBeenCalled();
      expect(awaiters.has(123)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('settles immediately when the child exits before its webhook', async () => {
    vi.useFakeTimers();
    try {
      const awaiters = new Map<number, SessionWebhookAwaiter>();
      const onTimeout = vi.fn();
      const result = waitForSessionWebhook({
        pid: 123,
        awaiters,
        timeoutMs: 15_000,
        timeoutMessage: 'timed out',
        onTimeout,
      });

      awaiters.get(123)?.(undefined);

      await expect(result).resolves.toEqual({
        type: 'error',
        errorMessage: 'Session process 123 exited before its webhook',
      });
      expect(onTimeout).not.toHaveBeenCalled();
      expect(awaiters.has(123)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reaps a real detached wrapper tree when no webhook arrives', async () => {
    const wrapper = spawn(process.execPath, ['-e', `
      const child = require('node:child_process').spawn(
        process.execPath,
        ['-e', 'setInterval(() => {}, 1000)'],
        { stdio: 'ignore' },
      );
      process.on('SIGTERM', () => {});
      process.stdout.write(String(child.pid) + '\\n');
      setInterval(() => {}, 1000);
    `], { detached: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const descendantPid = await new Promise<number>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('wrapper did not report its child')), 2000);
      wrapper.stdout?.once('data', (value) => {
        clearTimeout(timeout);
        resolve(Number(String(value).trim()));
      });
    });
    const isAlive = (pid: number): boolean => {
      try { process.kill(pid, 0); return true; } catch { return false; }
    };

    try {
      const result = waitForSessionWebhook({
        pid: wrapper.pid!,
        awaiters: new Map(),
        timeoutMs: 50,
        timeoutMessage: 'timed out',
        onTimeout: () => { killDaemonSessionTree(wrapper, 100); },
      });

      await expect(result).resolves.toEqual({ type: 'error', errorMessage: 'timed out' });
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(isAlive(wrapper.pid!)).toBe(false);
      expect(isAlive(descendantPid)).toBe(false);
    } finally {
      try { process.kill(-wrapper.pid!, 'SIGKILL'); } catch {}
      try { process.kill(descendantPid, 'SIGKILL'); } catch {}
    }
  }, 5000);

  it('rejects duplicate waiters without replacing the original', async () => {
    const awaiters = new Map<number, SessionWebhookAwaiter>();
    const first = waitForSessionWebhook({
      pid: 123,
      awaiters,
      timeoutMs: 10_000,
      timeoutMessage: 'first timeout',
      onTimeout: () => {},
    });
    const originalAwaiter = awaiters.get(123);
    const duplicate = waitForSessionWebhook({
      pid: 123,
      awaiters,
      timeoutMs: 10_000,
      timeoutMessage: 'duplicate timeout',
      onTimeout: () => {},
    });

    await expect(duplicate).resolves.toEqual({
      type: 'error',
      errorMessage: 'A session webhook waiter already exists for PID 123',
    });
    expect(awaiters.get(123)).toBe(originalAwaiter);
    originalAwaiter?.({ startedBy: 'daemon', pid: 123, happySessionId: 'first' });
    await expect(first).resolves.toEqual({ type: 'success', sessionId: 'first' });
  });

  it('still resolves the timeout error when cleanup throws', async () => {
    vi.useFakeTimers();
    try {
      const result = waitForSessionWebhook({
        pid: 123,
        awaiters: new Map(),
        timeoutMs: 50,
        timeoutMessage: 'timed out',
        onTimeout: () => { throw new Error('cleanup failed'); },
      });
      await vi.advanceTimersByTimeAsync(50);
      await expect(result).resolves.toEqual({ type: 'error', errorMessage: 'timed out' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits for asynchronous cleanup before returning the timeout error', async () => {
    vi.useFakeTimers();
    try {
      let cleanupFinished = false;
      const result = waitForSessionWebhook({
        pid: 123,
        awaiters: new Map(),
        timeoutMs: 50,
        timeoutMessage: 'timed out',
        onTimeout: async () => {
          await new Promise((resolve) => setTimeout(resolve, 100));
          cleanupFinished = true;
        },
      });
      await vi.advanceTimersByTimeAsync(149);
      expect(cleanupFinished).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await expect(result).resolves.toEqual({ type: 'error', errorMessage: 'timed out' });
      expect(cleanupFinished).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
