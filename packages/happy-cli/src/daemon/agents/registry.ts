import { AgentCardSchema, AGENT_FILES_TOUCHED_CAP } from '@slopus/happy-wire';
import type { AgentCard } from '@slopus/happy-wire';
import { logger } from '@/ui/logger';
import { readPersistedAgents, writePersistedAgents } from '@/persistence';

export class AgentRegistry {
  private cards = new Map<string, AgentCard>();

  load(): void {
    const raw = readPersistedAgents();
    let dropped = 0;
    for (const entry of raw) {
      const parsed = AgentCardSchema.safeParse(entry);
      if (parsed.success) {
        this.cards.set(parsed.data.id, parsed.data);
      } else {
        dropped++;
      }
    }
    logger.debug(`[AGENTS] Loaded ${this.cards.size} card(s) from disk${dropped ? `, dropped ${dropped} invalid` : ''}`);
  }

  private persist(): void {
    writePersistedAgents(Array.from(this.cards.values()));
  }

  all(): AgentCard[] {
    return Array.from(this.cards.values());
  }

  get(id: string): AgentCard | undefined {
    return this.cards.get(id);
  }

  cardForSession(sessionId: string): AgentCard | undefined {
    let historical: AgentCard | undefined;
    for (const card of this.cards.values()) {
      const last = card.lineage[card.lineage.length - 1];
      if (last?.sessionId === sessionId) return card;
      if (card.lineage.some((e) => e.sessionId === sessionId)) historical = card;
    }
    return historical;
  }

  put(card: AgentCard): AgentCard {
    this.cards.set(card.id, card);
    this.persist();
    return card;
  }

  update(id: string, mutate: (card: AgentCard) => AgentCard): AgentCard | undefined {
    const current = this.cards.get(id);
    if (!current) return undefined;
    const next = mutate(current);
    this.cards.set(id, next);
    this.persist();
    return next;
  }

  delete(id: string): boolean {
    const existed = this.cards.delete(id);
    if (existed) this.persist();
    return existed;
  }

  static appendFilesTouched(card: AgentCard, paths: string[]): string[] {
    const seen = new Set(card.filesTouched);
    const out = [...card.filesTouched];
    for (const p of paths) {
      if (seen.has(p)) continue;
      seen.add(p);
      out.push(p);
    }
    if (out.length > AGENT_FILES_TOUCHED_CAP) {
      out.splice(0, out.length - AGENT_FILES_TOUCHED_CAP);
    }
    return out;
  }
}
