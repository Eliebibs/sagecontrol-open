import { randomUUID } from 'node:crypto';
import {
  LoopScheduleSchema,
  LOOP_MAX_FIRES_CAP,
} from '@slopus/happy-wire';
import type { Loop, LoopSchedule, LoopState, LoopCreatedBy } from '@slopus/happy-wire';
import { logger } from '@/ui/logger';
import { LoopRegistry } from './registry';
import { computeNextFire } from './schedule';
import { injectUserMessage, type SessionEncryption } from './inject';

export const LOOP_TICK_MS = 15_000;
export const LOOP_REVIVAL_THROTTLE_MS = 60_000;
export const LOOP_EXHAUSTED_RETENTION_MS = 10 * 60_000;

export function isFinished(loop: Loop, nowMs: number): boolean {
  if (loop.state === 'cancelled') return true;
  if (loop.state !== 'exhausted') return false;
  const endedAt = Date.parse(loop.lastFiredAt ?? loop.createdAt);
  return !Number.isFinite(endedAt) || nowMs - endedAt >= LOOP_EXHAUSTED_RETENTION_MS;
}

export type LoopSchedulerDeps = {
  registry: LoopRegistry;
  machineId: string;
  token: string;
  isSessionAlive: (sessionId: string) => boolean;
  getSessionEncryption: (sessionId: string) => SessionEncryption | undefined;
  reviveSession: (sessionId: string) => Promise<{ ok: boolean; sessionId?: string; error?: string }>;
  publish: (loops: Loop[]) => void;
};

export type CreateLoopInput = {
  sessionId: string;
  name: string;
  prompt: string;
  schedule: unknown;
  maxFires: number;
  createdBy?: LoopCreatedBy;
};

export class LoopScheduler {
  private timer: NodeJS.Timeout | null = null;
  private lastRevivalBySession = new Map<string, number>();
  private ticking = false;

  constructor(private deps: LoopSchedulerDeps) {}

  start(): void {
    if (this.timer) return;
    this.deps.registry.load();
    this.sweep(Date.now());
    this.publish();
    this.timer = setInterval(() => {
      void this.tick(Date.now());
    }, LOOP_TICK_MS);
    this.timer.unref?.();
    logger.debug('[LOOPS] Scheduler started');
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private publish(): void {
    try {
      this.deps.publish(this.deps.registry.all());
    } catch (error) {
      logger.debug('[LOOPS] publish failed:', error);
    }
  }

  create(input: CreateLoopInput): Loop {
    const name = (input.name ?? '').trim();
    if (!name) throw new Error('loop name is required');
    if (input.prompt == null || input.prompt.length === 0) {
      throw new Error('loop prompt is required');
    }
    if (!Number.isInteger(input.maxFires) || input.maxFires < 1) {
      throw new Error('maxFires is required and must be a positive integer');
    }
    if (input.maxFires > LOOP_MAX_FIRES_CAP) {
      throw new Error(`maxFires exceeds cap of ${LOOP_MAX_FIRES_CAP}`);
    }
    const schedule = parseSchedule(input.schedule);

    const nowMs = Date.now();
    const loop: Loop = {
      id: randomUUID(),
      name,
      sessionId: input.sessionId,
      machineId: this.deps.machineId,
      prompt: input.prompt,
      schedule,
      state: 'armed',
      nextFireAt: toIso(initialNextFire(schedule, nowMs)),
      lastFiredAt: null,
      fireCount: 0,
      maxFires: input.maxFires,
      createdBy: input.createdBy ?? 'agent',
      createdAt: toIso(nowMs)!,
      fireLog: [],
    };
    this.deps.registry.put(loop);
    this.publish();
    logger.debug(`[LOOPS] Created loop ${loop.id} (${loop.name}) for session ${loop.sessionId}`);
    return loop;
  }

  updateLoop(id: string, patch: { prompt?: string; schedule?: unknown; maxFires?: number }): Loop {
    const existing = this.deps.registry.get(id);
    if (!existing) throw new Error(`loop ${id} not found`);
    if (existing.state === 'cancelled') throw new Error('cannot update a cancelled loop');

    let schedule = existing.schedule;
    if (patch.schedule !== undefined) schedule = parseSchedule(patch.schedule);

    let maxFires = existing.maxFires;
    if (patch.maxFires !== undefined) {
      if (!Number.isInteger(patch.maxFires) || patch.maxFires < 1) {
        throw new Error('maxFires must be a positive integer');
      }
      if (patch.maxFires > LOOP_MAX_FIRES_CAP) {
        throw new Error(`maxFires exceeds cap of ${LOOP_MAX_FIRES_CAP}`);
      }
      maxFires = patch.maxFires;
    }

    const updated = this.deps.registry.update(id, (loop) => {
      const next: Loop = { ...loop, schedule, maxFires };
      if (patch.prompt !== undefined) next.prompt = patch.prompt;

      if (next.state === 'exhausted' && next.fireCount < maxFires) {
        next.state = 'armed';
      }
      if (next.state === 'armed') {
        const anchorMs = Date.parse(next.createdAt);
        next.nextFireAt = toIso(computeNextFire(schedule, Date.now(), anchorMs));
      }
      return next;
    })!;
    this.publish();
    return updated;
  }

  pause(id: string): Loop {
    return this.transition(id, (loop) => {
      if (loop.state === 'cancelled' || loop.state === 'exhausted') {
        throw new Error(`cannot pause a ${loop.state} loop`);
      }
      return { ...loop, state: 'paused', nextFireAt: null };
    });
  }

  resume(id: string): Loop {
    return this.transition(id, (loop) => {
      if (loop.state !== 'paused') throw new Error(`cannot resume a ${loop.state} loop`);
      const anchorMs = Date.parse(loop.createdAt);
      return {
        ...loop,
        state: 'armed',
        nextFireAt: toIso(computeNextFire(loop.schedule, Date.now(), anchorMs)),
      };
    });
  }

  cancel(id: string): Loop {
    return this.transition(id, (loop) => ({ ...loop, state: 'cancelled', nextFireAt: null }));
  }

  list(sessionId: string): Loop[] {
    return this.deps.registry.forSession(sessionId);
  }

  snapshot(): Loop[] {
    return this.deps.registry.all();
  }

  cancelForSession(sessionId: string): void {
    let changed = false;
    for (const loop of this.deps.registry.forSession(sessionId)) {
      if (loop.state === 'cancelled') continue;
      this.deps.registry.update(loop.id, (l) => ({ ...l, state: 'cancelled', nextFireAt: null }));
      changed = true;
    }
    if (changed) {
      logger.debug(`[LOOPS] Cancelled loops for closed session ${sessionId}`);
      this.publish();
    }
  }

  private transition(id: string, mutate: (loop: Loop) => Loop): Loop {
    const updated = this.deps.registry.update(id, mutate);
    if (!updated) throw new Error(`loop ${id} not found`);
    this.publish();
    return updated;
  }

  async tick(nowMs: number): Promise<{ fired: string[]; missed: string[]; exhausted: string[] }> {
    const summary = { fired: [] as string[], missed: [] as string[], exhausted: [] as string[] };
    if (this.ticking) return summary;
    this.ticking = true;
    try {
      let mutated = this.sweep(nowMs) > 0;
      for (const loop of this.deps.registry.all()) {
        if (loop.state !== 'armed') continue;
        if (!loop.nextFireAt) continue;
        const due = Date.parse(loop.nextFireAt);
        if (Number.isNaN(due) || due > nowMs) continue;

        const result = await this.fireLoop(loop, nowMs);
        mutated = true;
        if (result === 'fired') summary.fired.push(loop.id);
        else if (result === 'exhausted') { summary.fired.push(loop.id); summary.exhausted.push(loop.id); }
        else summary.missed.push(loop.id);
      }
      if (mutated) this.publish();
      return summary;
    } finally {
      this.ticking = false;
    }
  }

  private sweep(nowMs: number): number {
    const dropped = this.deps.registry.prune((loop) => isFinished(loop, nowMs));
    if (dropped) logger.debug(`[LOOPS] Dropped ${dropped} finished loop(s)`);
    return dropped;
  }

  private async fireLoop(loop: Loop, nowMs: number): Promise<'fired' | 'exhausted' | 'missed'> {
    const alive = this.deps.isSessionAlive(loop.sessionId);
    const encryption = this.deps.getSessionEncryption(loop.sessionId);

    if (!alive || !encryption) {
      this.maybeRevive(loop.sessionId);
      this.recordFire(loop.id, {
        at: toIso(nowMs)!,
        ok: false,
        missed: true,
        error: alive ? 'session encryption unavailable' : 'session not alive',
      });
      return 'missed';
    }

    try {
      await injectUserMessage({
        sessionId: loop.sessionId,
        prompt: loop.prompt,
        encryption,
        token: this.deps.token,
        sentFrom: `loop:${loop.id}`,
      });
    } catch (error) {
      this.recordFire(loop.id, {
        at: toIso(nowMs)!,
        ok: false,
        missed: false,
        error: error instanceof Error ? error.message : String(error),
      });
      return 'missed';
    }

    let becameExhausted = false;
    this.deps.registry.update(loop.id, (l) => {
      const fireCount = l.fireCount + 1;
      const fireLog = LoopRegistry.appendFireLog(l, { at: toIso(nowMs)!, ok: true });
      if (fireCount >= l.maxFires) {
        becameExhausted = true;
        return { ...l, fireCount, lastFiredAt: toIso(nowMs), state: 'exhausted' as LoopState, nextFireAt: null, fireLog };
      }
      const anchorMs = Date.parse(l.createdAt);
      return {
        ...l,
        fireCount,
        lastFiredAt: toIso(nowMs),
        nextFireAt: toIso(computeNextFire(l.schedule, nowMs, anchorMs)),
        fireLog,
      };
    });
    return becameExhausted ? 'exhausted' : 'fired';
  }

  private recordFire(id: string, entry: { at: string; ok: boolean; missed?: boolean; error?: string }): void {
    this.deps.registry.update(id, (l) => ({
      ...l,
      fireLog: LoopRegistry.appendFireLog(l, entry),
    }));
  }

  private maybeRevive(sessionId: string): void {
    const last = this.lastRevivalBySession.get(sessionId) ?? 0;
    const now = Date.now();
    if (now - last < LOOP_REVIVAL_THROTTLE_MS) return;
    this.lastRevivalBySession.set(sessionId, now);
    void this.deps
      .reviveSession(sessionId)
      .then((r) => {
        if (r.ok) {
          logger.debug(`[LOOPS] Revival requested for dead session ${sessionId}`);
          if (r.sessionId && r.sessionId !== sessionId) {
            this.remapSession(sessionId, r.sessionId);
          }
        } else {
          logger.debug(`[LOOPS] Revival failed for session ${sessionId}: ${r.error}`);
        }
      })
      .catch((e) => logger.debug(`[LOOPS] Revival threw for ${sessionId}:`, e));
  }

  private remapSession(oldSessionId: string, newSessionId: string): void {
    let changed = false;
    for (const loop of this.deps.registry.forSession(oldSessionId)) {
      this.deps.registry.update(loop.id, (l) => ({ ...l, sessionId: newSessionId }));
      changed = true;
    }
    if (changed) {
      this.lastRevivalBySession.delete(oldSessionId);
      logger.debug(`[LOOPS] Remapped loops ${oldSessionId} → ${newSessionId} after rebirth`);
      this.publish();
    }
  }
}

export function parseSchedule(input: unknown): LoopSchedule {
  const parsed = LoopScheduleSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(`invalid schedule: ${parsed.error.issues.map((i) => i.message).join('; ')}`);
  }
  const schedule = parsed.data;
  if (schedule.kind === 'cron') {
    computeNextFire(schedule, Date.now(), Date.now());
  }
  return schedule;
}

export function initialNextFire(schedule: LoopSchedule, nowMs: number): number | null {
  if (schedule.kind === 'once') {
    const at = Date.parse(schedule.at);
    return Number.isNaN(at) ? null : at;
  }
  return computeNextFire(schedule, nowMs, nowMs);
}

function toIso(ms: number | null): string | null {
  return ms == null ? null : new Date(ms).toISOString();
}
