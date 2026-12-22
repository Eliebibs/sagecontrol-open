import type { AgentCard } from '@slopus/happy-wire';
import { logger } from '@/ui/logger';
import { autoCanWriteCharter, autoCanWriteDigest, autoCanWriteName, autoCanWriteTags, type AgentManager } from './manager';
import { seedCharterFrom, type CharterTranscriptInput } from './charterTranscript';
import { buildSummarizePrompt, parseSummaryResponse } from './charterSummarizer';

export const CHARTER_TICK_MS = 60_000;
export const SUMMARIZE_MIN_MESSAGES = 20;
export const SUMMARIZE_COOLDOWN_MS = 30 * 60_000;
export const FAILURE_BACKOFF_BASE_MS = 10 * 60_000;
export const FAILURE_BACKOFF_CAP_MS = 4 * 60 * 60_000;

export type CharterEngineDeps = {
  listCards: () => AgentCard[];
  autoUpdate: AgentManager['autoUpdateCard'];
  readTranscript: (sessionId: string) =>
    | { input: CharterTranscriptInput; mtimeMs: number }
    | null
    | Promise<{ input: CharterTranscriptInput; mtimeMs: number } | null>;
  summarize: (prompt: string) => Promise<string | null>;
  now?: () => number;
};

export class CharterEngine {
  private timer: ReturnType<typeof setInterval> | null = null;
  private ticking = false;
  private failBackoffUntil = new Map<string, number>();
  private failStreak = new Map<string, number>();

  constructor(private deps: CharterEngineDeps) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => { void this.tick(); }, CHARTER_TICK_MS);
    this.timer.unref?.();
    void this.tick();
    logger.debug('[CHARTER] Engine started');
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      const now = this.deps.now?.() ?? Date.now();
      type Candidate = { card: AgentCard; input: CharterTranscriptInput; mtimeMs: number };
      const candidates: Candidate[] = [];
      for (const card of this.deps.listCards()) {
        const latest = card.lineage[card.lineage.length - 1];
        if (!latest) continue;
        const transcript = await this.deps.readTranscript(latest.sessionId);
        if (!transcript) continue;
        if (!card.charter.trim() && autoCanWriteCharter(card)) {
          this.deps.autoUpdate(card.id, { charter: seedCharterFrom(transcript.input.firstUserPrompt) }, { stamp: false });
        }
        const auto = card.autoUpdatedAt ? Date.parse(card.autoUpdatedAt) : 0;
        const eligible = transcript.input.messageCount >= SUMMARIZE_MIN_MESSAGES
          && (autoCanWriteCharter(card) || autoCanWriteDigest(card) || autoCanWriteName(card) || autoCanWriteTags(card))
          && (!auto || transcript.mtimeMs > auto)
          && (!auto || now - auto >= SUMMARIZE_COOLDOWN_MS)
          && now >= (this.failBackoffUntil.get(card.id) ?? 0);
        if (eligible) candidates.push({ card, ...transcript });
      }

      const pick = candidates.sort((a, b) => b.mtimeMs - a.mtimeMs)[0];
      if (!pick) return;

      const prompt = buildSummarizePrompt({
        name: pick.card.name,
        projectPath: pick.card.projectPath,
        firstUserPrompt: pick.input.firstUserPrompt,
        tail: pick.input.tail,
        existingCharter: pick.card.charter,
        existingDigest: pick.card.digest,
        existingTags: pick.card.tags,
        nameIsAuto: autoCanWriteName(pick.card),
      });
      const raw = await this.deps.summarize(prompt);
      const summary = raw ? parseSummaryResponse(raw) : null;
      if (summary) {
        this.deps.autoUpdate(pick.card.id, { charter: summary.charter, digest: summary.digest, name: summary.name, tags: summary.tags });
        this.failBackoffUntil.delete(pick.card.id);
        this.failStreak.delete(pick.card.id);
        logger.debug(`[CHARTER] Summarized card ${pick.card.id} (${pick.card.name})`);
      } else {
        const streak = (this.failStreak.get(pick.card.id) ?? 0) + 1;
        this.failStreak.set(pick.card.id, streak);
        const backoff = Math.min(FAILURE_BACKOFF_BASE_MS * 2 ** (streak - 1), FAILURE_BACKOFF_CAP_MS);
        this.failBackoffUntil.set(pick.card.id, (this.deps.now?.() ?? Date.now()) + backoff);
        logger.debug(`[CHARTER] Summarize failed for ${pick.card.id}; backoff ${backoff}ms (streak ${streak})`);
      }
    } catch (error) {
      logger.debug('[CHARTER] tick failed:', error);
    } finally {
      this.ticking = false;
    }
  }
}
