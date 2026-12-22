import { LoopSchema, LOOP_FIRE_LOG_SIZE } from '@slopus/happy-wire';
import type { Loop, LoopFireLogEntry } from '@slopus/happy-wire';
import { logger } from '@/ui/logger';
import { readPersistedLoops, writePersistedLoops } from '@/persistence';

export class LoopRegistry {
  private loops = new Map<string, Loop>();

  load(): void {
    const raw = readPersistedLoops();
    let dropped = 0;
    for (const entry of raw) {
      const parsed = LoopSchema.safeParse(entry);
      if (parsed.success) {
        this.loops.set(parsed.data.id, parsed.data);
      } else {
        dropped++;
      }
    }
    logger.debug(`[LOOPS] Loaded ${this.loops.size} loop(s) from disk${dropped ? `, dropped ${dropped} invalid` : ''}`);
  }

  private persist(): void {
    writePersistedLoops(Array.from(this.loops.values()));
  }

  all(): Loop[] {
    return Array.from(this.loops.values());
  }

  get(id: string): Loop | undefined {
    return this.loops.get(id);
  }

  forSession(sessionId: string): Loop[] {
    return this.all().filter((l) => l.sessionId === sessionId);
  }

  put(loop: Loop): Loop {
    this.loops.set(loop.id, loop);
    this.persist();
    return loop;
  }

  update(id: string, mutate: (loop: Loop) => Loop): Loop | undefined {
    const current = this.loops.get(id);
    if (!current) return undefined;
    const next = mutate(current);
    this.loops.set(id, next);
    this.persist();
    return next;
  }

  delete(id: string): boolean {
    const existed = this.loops.delete(id);
    if (existed) this.persist();
    return existed;
  }

  prune(shouldDrop: (loop: Loop) => boolean): number {
    let dropped = 0;
    for (const loop of this.loops.values()) {
      if (shouldDrop(loop)) {
        this.loops.delete(loop.id);
        dropped++;
      }
    }
    if (dropped) this.persist();
    return dropped;
  }

  static appendFireLog(loop: Loop, entry: LoopFireLogEntry): LoopFireLogEntry[] {
    const log = [...(loop.fireLog ?? []), entry];
    if (log.length > LOOP_FIRE_LOG_SIZE) {
      log.splice(0, log.length - LOOP_FIRE_LOG_SIZE);
    }
    return log;
  }
}
