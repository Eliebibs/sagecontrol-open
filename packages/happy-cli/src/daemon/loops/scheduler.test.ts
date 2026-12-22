import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockConfiguration = vi.hoisted(() => ({
  loopsFile: '',
  serverUrl: 'http://localhost:0',
  logsDir: '/tmp',
  isDaemonProcess: false,
}));
vi.mock('@/configuration', () => ({ configuration: mockConfiguration }));

const injectMock = vi.hoisted(() => ({ fn: vi.fn((..._args: any[]): Promise<void> => Promise.resolve()) }));
vi.mock('./inject', () => ({ injectUserMessage: (...args: any[]) => injectMock.fn(...args) }));

import { LOOP_EXHAUSTED_RETENTION_MS, LoopScheduler, type LoopSchedulerDeps } from './scheduler';
import { LoopRegistry } from './registry';
import type { Loop } from '@slopus/happy-wire';

let tmpDir: string;

function makeDeps(over: Partial<LoopSchedulerDeps> = {}): { deps: LoopSchedulerDeps; published: Loop[][] } {
  const published: Loop[][] = [];
  const enc = { encryptionKey: new Uint8Array([1, 2, 3]), encryptionVariant: 'legacy' as const };
  const deps: LoopSchedulerDeps = {
    registry: new LoopRegistry(),
    machineId: 'machine-1',
    token: 'tok',
    isSessionAlive: () => true,
    getSessionEncryption: () => enc,
    reviveSession: vi.fn(async () => ({ ok: true })),
    publish: (loops) => published.push(loops.map((l) => ({ ...l }))),
    ...over,
  };
  return { deps, published };
}

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), 'loops-test-'));
  mockConfiguration.loopsFile = join(tmpDir, 'loops.json');
  injectMock.fn.mockClear();
});
afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

describe('create + validation', () => {
  it('creates an armed interval loop with a future nextFireAt', () => {
    const { deps } = makeDeps();
    const s = new LoopScheduler(deps);
    const loop = s.create({ sessionId: 'sess-1', name: 'watch', prompt: 'check', schedule: { kind: 'interval', seconds: 60 }, maxFires: 5 });
    expect(loop.state).toBe('armed');
    expect(loop.fireCount).toBe(0);
    expect(loop.machineId).toBe('machine-1');
    expect(Date.parse(loop.nextFireAt!)).toBeGreaterThan(Date.now());
  });

  it('rejects missing name, missing/oversized maxFires, and bad schedules', () => {
    const { deps } = makeDeps();
    const s = new LoopScheduler(deps);
    expect(() => s.create({ sessionId: 's', name: '  ', prompt: 'p', schedule: { kind: 'interval', seconds: 1 }, maxFires: 1 })).toThrow(/name/);
    expect(() => s.create({ sessionId: 's', name: 'n', prompt: 'p', schedule: { kind: 'interval', seconds: 1 }, maxFires: 0 })).toThrow(/maxFires/);
    expect(() => s.create({ sessionId: 's', name: 'n', prompt: 'p', schedule: { kind: 'interval', seconds: 1 }, maxFires: 501 })).toThrow(/cap/);
    expect(() => s.create({ sessionId: 's', name: 'n', prompt: 'p', schedule: { kind: 'bogus' } as any, maxFires: 1 })).toThrow(/schedule/);
    expect(() => s.create({ sessionId: 's', name: 'n', prompt: 'p', schedule: { kind: 'cron', expr: 'not a cron' }, maxFires: 1 })).toThrow();
  });
});

describe('tick — firing, injection, exhaustion', () => {
  it('injects when due and advances counters', async () => {
    const { deps, published } = makeDeps();
    const s = new LoopScheduler(deps);
    const loop = s.create({ sessionId: 'sess-1', name: 'n', prompt: 'do the thing', schedule: { kind: 'interval', seconds: 60 }, maxFires: 3 });

    let sum = await s.tick(Date.now());
    expect(sum.fired).toHaveLength(0);
    expect(injectMock.fn).not.toHaveBeenCalled();

    const due = Date.parse(loop.nextFireAt!) + 1;
    sum = await s.tick(due);
    expect(sum.fired).toEqual([loop.id]);
    expect(injectMock.fn).toHaveBeenCalledTimes(1);
    expect(injectMock.fn.mock.calls[0][0]).toMatchObject({ sessionId: 'sess-1', prompt: 'do the thing', sentFrom: `loop:${loop.id}` });

    const after = deps.registry.get(loop.id)!;
    expect(after.fireCount).toBe(1);
    expect(after.lastFiredAt).not.toBeNull();
    expect(Date.parse(after.nextFireAt!)).toBeGreaterThan(due);
    expect(after.fireLog?.at(-1)).toMatchObject({ ok: true });
    expect(published.length).toBeGreaterThanOrEqual(2);
  });

  it('transitions to exhausted at maxFires', async () => {
    const { deps } = makeDeps();
    const s = new LoopScheduler(deps);
    const loop = s.create({ sessionId: 'sess-1', name: 'n', prompt: 'p', schedule: { kind: 'interval', seconds: 10 }, maxFires: 2 });

    let t = Date.parse(loop.nextFireAt!) + 1;
    await s.tick(t);
    let cur = deps.registry.get(loop.id)!;
    expect(cur.fireCount).toBe(1);
    expect(cur.state).toBe('armed');

    t = Date.parse(cur.nextFireAt!) + 1;
    const sum = await s.tick(t);
    cur = deps.registry.get(loop.id)!;
    expect(cur.fireCount).toBe(2);
    expect(cur.state).toBe('exhausted');
    expect(cur.nextFireAt).toBeNull();
    expect(sum.exhausted).toEqual([loop.id]);

    injectMock.fn.mockClear();
    await s.tick(t + 1_000_000);
    expect(injectMock.fn).not.toHaveBeenCalled();
  });

  it('fires a `once` loop exactly once then exhausts', async () => {
    const { deps } = makeDeps();
    const s = new LoopScheduler(deps);
    const at = new Date(Date.now() + 1000).toISOString();
    const loop = s.create({ sessionId: 'sess-1', name: 'n', prompt: 'p', schedule: { kind: 'once', at }, maxFires: 1 });
    await s.tick(Date.parse(at) + 1);
    const cur = deps.registry.get(loop.id)!;
    expect(cur.fireCount).toBe(1);
    expect(cur.state).toBe('exhausted');
    expect(injectMock.fn).toHaveBeenCalledTimes(1);
  });
});

describe('tick — dead session miss handling', () => {
  it('records a missed fire, attempts revival, and stays armed & due', async () => {
    const revive = vi.fn(async () => ({ ok: false, error: 'not tracked' }));
    const { deps } = makeDeps({ isSessionAlive: () => false, getSessionEncryption: () => undefined, reviveSession: revive });
    const s = new LoopScheduler(deps);
    const loop = s.create({ sessionId: 'dead', name: 'n', prompt: 'p', schedule: { kind: 'interval', seconds: 60 }, maxFires: 5 });

    const due = Date.parse(loop.nextFireAt!) + 1;
    const sum = await s.tick(due);
    expect(sum.missed).toEqual([loop.id]);
    expect(injectMock.fn).not.toHaveBeenCalled();
    expect(revive).toHaveBeenCalledWith('dead');

    const cur = deps.registry.get(loop.id)!;
    expect(cur.fireCount).toBe(0);
    expect(cur.state).toBe('armed');
    expect(Date.parse(cur.nextFireAt!)).toBeLessThanOrEqual(due);
    expect(cur.fireLog?.at(-1)).toMatchObject({ ok: false, missed: true });
  });
});

describe('pause / resume / cancel', () => {
  it('pause clears nextFireAt and stops firing; resume re-arms', async () => {
    const { deps } = makeDeps();
    const s = new LoopScheduler(deps);
    const loop = s.create({ sessionId: 's', name: 'n', prompt: 'p', schedule: { kind: 'interval', seconds: 30 }, maxFires: 9 });

    s.pause(loop.id);
    expect(deps.registry.get(loop.id)!.state).toBe('paused');
    expect(deps.registry.get(loop.id)!.nextFireAt).toBeNull();
    await s.tick(Date.now() + 10_000_000);
    expect(injectMock.fn).not.toHaveBeenCalled();

    const resumed = s.resume(loop.id);
    expect(resumed.state).toBe('armed');
    expect(resumed.nextFireAt).not.toBeNull();
  });

  it('cancel is terminal', () => {
    const { deps } = makeDeps();
    const s = new LoopScheduler(deps);
    const loop = s.create({ sessionId: 's', name: 'n', prompt: 'p', schedule: { kind: 'interval', seconds: 30 }, maxFires: 9 });
    s.cancel(loop.id);
    expect(deps.registry.get(loop.id)!.state).toBe('cancelled');
    expect(() => s.resume(loop.id)).toThrow();
    expect(() => s.pause(loop.id)).toThrow();
  });

  it('cancelForSession cancels every loop of a closed session', () => {
    const { deps } = makeDeps();
    const s = new LoopScheduler(deps);
    const a = s.create({ sessionId: 'x', name: 'a', prompt: 'p', schedule: { kind: 'interval', seconds: 30 }, maxFires: 9 });
    const b = s.create({ sessionId: 'x', name: 'b', prompt: 'p', schedule: { kind: 'interval', seconds: 30 }, maxFires: 9 });
    const other = s.create({ sessionId: 'y', name: 'c', prompt: 'p', schedule: { kind: 'interval', seconds: 30 }, maxFires: 9 });
    s.cancelForSession('x');
    expect(deps.registry.get(a.id)!.state).toBe('cancelled');
    expect(deps.registry.get(b.id)!.state).toBe('cancelled');
    expect(deps.registry.get(other.id)!.state).toBe('armed');
  });
});

describe('persistence round-trip', () => {
  it('reloads loops from disk into a fresh registry', () => {
    const { deps } = makeDeps();
    const s = new LoopScheduler(deps);
    const loop = s.create({ sessionId: 's', name: 'persist-me', prompt: 'p', schedule: { kind: 'cron', expr: '0 9 * * 1-5' }, maxFires: 100 });

    const fresh = new LoopRegistry();
    fresh.load();
    const reloaded = fresh.get(loop.id);
    expect(reloaded).toBeDefined();
    expect(reloaded!.name).toBe('persist-me');
    expect(reloaded!.schedule).toEqual({ kind: 'cron', expr: '0 9 * * 1-5' });
    expect(reloaded!.maxFires).toBe(100);
  });

  it('fire-log ring buffer is bounded to 20 entries', async () => {
    const revive = vi.fn(async () => ({ ok: false }));
    const { deps } = makeDeps({ isSessionAlive: () => false, getSessionEncryption: () => undefined, reviveSession: revive });
    const s = new LoopScheduler(deps);
    const loop = s.create({ sessionId: 'dead', name: 'n', prompt: 'p', schedule: { kind: 'interval', seconds: 1 }, maxFires: 500 });
    for (let i = 0; i < 30; i++) {
      await s.tick(Date.parse(loop.nextFireAt!) + 1 + i);
    }
    const cur = deps.registry.get(loop.id)!;
    expect(cur.fireLog!.length).toBeLessThanOrEqual(20);
  });
});

describe('finished loops leave the registry', () => {
  const DAY = 24 * 60 * 60_000;

  it('drops an exhausted loop ten minutes after its last fire, not before', async () => {
    const { deps, published } = makeDeps();
    const s = new LoopScheduler(deps);
    const loop = s.create({ sessionId: 's', name: 'once', prompt: 'p', schedule: { kind: 'interval', seconds: 1 }, maxFires: 1 });
    const t0 = Date.parse(loop.nextFireAt!);

    await s.tick(t0);
    expect(deps.registry.get(loop.id)!.state).toBe('exhausted');

    await s.tick(t0 + LOOP_EXHAUSTED_RETENTION_MS - 1_000);
    expect(deps.registry.get(loop.id)).toBeDefined();

    await s.tick(t0 + LOOP_EXHAUSTED_RETENTION_MS);
    expect(deps.registry.get(loop.id)).toBeUndefined();
    expect(published.at(-1)!.find((l) => l.id === loop.id)).toBeUndefined();
  });

  it('drops a cancelled loop on the next tick', async () => {
    const { deps } = makeDeps();
    const s = new LoopScheduler(deps);
    const loop = s.create({ sessionId: 's', name: 'n', prompt: 'p', schedule: { kind: 'interval', seconds: 30 }, maxFires: 9 });
    s.cancel(loop.id);
    await s.tick(Date.now());
    expect(deps.registry.get(loop.id)).toBeUndefined();
  });

  it('start() sweeps finished loops persisted by an older daemon', () => {
    const { deps } = makeDeps();
    const s1 = new LoopScheduler(deps);
    const live = s1.create({ sessionId: 's', name: 'live', prompt: 'p', schedule: { kind: 'interval', seconds: 30 }, maxFires: 9 });
    const dead = s1.create({ sessionId: 's', name: 'dead', prompt: 'p', schedule: { kind: 'interval', seconds: 30 }, maxFires: 9 });
    s1.cancel(dead.id);

    const fresh = makeDeps();
    const s2 = new LoopScheduler(fresh.deps);
    s2.start();
    try {
      expect(fresh.deps.registry.get(live.id)).toBeDefined();
      expect(fresh.deps.registry.get(dead.id)).toBeUndefined();
      expect(fresh.published[0].map((l) => l.id)).toEqual([live.id]);
    } finally {
      s2.stop();
    }
  });
});
