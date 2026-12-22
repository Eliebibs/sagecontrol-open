import { IMMORTAL_CONTRACT_PROMPT, autoCanWriteCharter, autoCanWriteDigest, autoCanWriteName, autoCanWriteTags, immortalStatusFor, withImmortalStatus, buildRebirthContext, workspaceContext } from './card-context';
export { IMMORTAL_CONTRACT_PROMPT, autoCanWriteCharter, autoCanWriteDigest, autoCanWriteName, autoCanWriteTags, immortalStatusFor, withImmortalStatus, buildRebirthContext } from './card-context';

import { basename } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  AgentCardSchema,
  AGENT_TEXT_MAX_BYTES,
  AGENT_ALERTS_CAP,
  AGENT_ALERT_TITLE_MAX_CHARS,
  AGENT_ALERT_BODY_MAX_CHARS,
} from '@slopus/happy-wire';
import type {
  AgentCard,
  AgentProvider,
  AgentBirth,
  AgentReviveResult,
  AgentArchiveResult,
  AgentAlert,
  AgentAlertSeverity, AgentWorkspaceFacet } from '@slopus/happy-wire';
import { logger } from '@/ui/logger';
import { AgentRegistry } from './registry';
import { validateWikiPath, resolveWikiRoot } from './wiki';
import { injectUserMessage, type SessionEncryption } from '../loops/inject';

export type DeterministicCardFields = {
  provider: string;
  projectPath: string;
  machineId: string;
  name?: string;
};

export type AgentManagerDeps = {
  registry: AgentRegistry;
  machineId: string;
  token: string;
  isSessionAlive: (sessionId: string) => boolean;
  isSessionTransitioning?: (sessionId: string) => boolean;
  getSessionEncryption: (sessionId: string) => SessionEncryption | undefined;
  resumeSession: (sessionId: string) => Promise<{ ok: boolean; error?: string }>;
  spawnSession: (opts: { directory: string; agent: AgentProvider; modelMode?: string }) => Promise<{ ok: boolean; sessionId?: string; error?: string }>;
  switchProvider?: (sessionId: string, provider: 'claude' | 'codex') => Promise<AgentReviveResult>;
  stopSession: (sessionId: string) => boolean;
  publish: (cards: AgentCard[]) => void;
};

function toAgentProvider(flavor: string | undefined): { provider: AgentProvider; flagged: boolean } {
  if (flavor === 'codex') return { provider: 'codex', flagged: false };
  if (flavor === 'kimi') return { provider: 'kimi', flagged: false };
  if (!flavor || flavor === 'claude') return { provider: 'claude', flagged: false };
  return { provider: 'claude', flagged: true };
}

function nowIso(): string {
  return new Date().toISOString();
}

const AGENT_TEXT_CAP = AGENT_TEXT_MAX_BYTES;
export type AutoField = 'charter' | 'digest' | 'name' | 'tags';

export class AgentManager {
  constructor(private deps: AgentManagerDeps) {}

  start(): void {
    this.deps.registry.load();
    this.publish();
    logger.debug('[AGENTS] Manager started');
  }

  snapshot(): AgentCard[] {
    return this.deps.registry.all();
  }

  private publish(): void {
    try {
      this.deps.publish(this.deps.registry.all());
    } catch (error) {
      logger.debug('[AGENTS] publish failed:', error);
    }
  }

  setModelMode(sessionId: string, modelMode: string): void {
    this.mutateBySession(sessionId, (c) => (c.modelMode === modelMode ? c : { ...c, modelMode }));
  }

  ensureCardForSession(sessionId: string, det: DeterministicCardFields): AgentCard {
    const existing = this.deps.registry.cardForSession(sessionId);
    if (existing) {
      const updated = this.deps.registry.update(existing.id, (c) => ({
        ...c,
        projectPath: det.projectPath || c.projectPath,
        machineId: det.machineId || c.machineId,
        name: c.name || det.name || c.name,
        ...(!c.name && det.name ? { nameSource: 'auto' as const } : {}),
        lastActiveAt: nowIso(),
        state: 'active',
      }))!;
      this.publish();
      return updated;
    }

    const { provider, flagged } = toAgentProvider(det.provider);
    if (flagged) {
      logger.debug(`[AGENTS] Session ${sessionId} flavor='${det.provider}' not representable in card provider enum; recorded as 'claude' (lineage keeps true flavor). FLAG.`);
    }
    const card: AgentCard = {
      id: randomUUID(),
      name: det.name || basename(det.projectPath || '') || 'agent',
      nameSource: 'auto',
      charter: '',
      digest: '',
      machineId: det.machineId || this.deps.machineId,
      projectPath: det.projectPath || '',
      provider,
      lineage: [
        {
          sessionId,
          provider: det.provider || 'claude',
          startedAt: nowIso(),
          endedAt: null,
          birth: 'new',
        },
      ],
      filesTouched: [],
      lastActiveAt: nowIso(),
      state: 'active',
      tags: [],
    };
    this.deps.registry.put(card);
    this.publish();
    logger.debug(`[AGENTS] Created card ${card.id} (${card.name}) for session ${sessionId} [provider=${provider}, birth=new]`);
    return card;
  }

  updateCharter(sessionId: string, charter: string): { ok: boolean; card?: AgentCard; error?: string } {
    if (charter.length > AGENT_TEXT_CAP) {
      return { ok: false, error: `charter too long (${charter.length} chars > ${AGENT_TEXT_CAP} cap); shorten it` };
    }
    return this.mutateBySession(sessionId, (c) => withImmortalStatus({ ...c, charter, charterSource: 'agent', lastActiveAt: nowIso(), state: 'active' }));
  }

  updateDigest(sessionId: string, digest: string): { ok: boolean; card?: AgentCard; error?: string } {
    if (digest.length > AGENT_TEXT_CAP) {
      return { ok: false, error: `digest too long (${digest.length} chars > ${AGENT_TEXT_CAP} cap); shorten it` };
    }
    return this.mutateBySession(sessionId, (c) => ({ ...c, digest, digestSource: 'agent', lastActiveAt: nowIso(), state: 'active' }));
  }

  autoUpdateCard(
    cardId: string,
    text: { charter?: string; digest?: string; name?: string; tags?: string[] },
    opts: { stamp?: boolean } = {},
  ): { ok: boolean; wrote: AutoField[]; error?: string } {
    const card = this.deps.registry.get(cardId);
    if (!card) return { ok: false, wrote: [], error: `card ${cardId} not found` };
    const wrote: AutoField[] = [];
    const charter = text.charter?.slice(0, AGENT_TEXT_CAP);
    const digest = text.digest?.slice(0, AGENT_TEXT_CAP);
    const name = text.name?.trim();
    const tags = text.tags?.filter((t) => t.trim()).slice(0, 12);
    if (charter?.trim() && autoCanWriteCharter(card)) wrote.push('charter');
    if (digest?.trim() && autoCanWriteDigest(card)) wrote.push('digest');
    if (name && name !== card.name && autoCanWriteName(card)) wrote.push('name');
    if (tags && tags.length > 0 && autoCanWriteTags(card)) wrote.push('tags');
    if (wrote.length === 0) return { ok: true, wrote };
    this.deps.registry.update(cardId, (c) => withImmortalStatus({
      ...c,
      ...(wrote.includes('charter') ? { charter: charter!, charterSource: 'auto' as const } : {}),
      ...(wrote.includes('digest') ? { digest: digest!, digestSource: 'auto' as const } : {}),
      ...(wrote.includes('name') ? { name: name!, nameSource: 'auto' as const } : {}),
      ...(wrote.includes('tags') ? { tags: tags!, tagsSource: 'auto' as const } : {}),
      ...(opts.stamp === false ? {} : { autoUpdatedAt: nowIso() }),
    }));
    this.publish();
    return { ok: true, wrote };
  }

  raiseAlert(
    sessionId: string,
    alert: { title: string; body: string; severity?: AgentAlertSeverity },
  ): { ok: boolean; alertId?: string; card?: AgentCard; error?: string } {
    const entry: AgentAlert = {
      id: randomUUID(),
      sessionId,
      title: alert.title.slice(0, AGENT_ALERT_TITLE_MAX_CHARS),
      body: alert.body.slice(0, AGENT_ALERT_BODY_MAX_CHARS),
      severity: alert.severity ?? 'info',
      createdAt: nowIso(),
    };
    const res = this.mutateBySession(sessionId, (c) => ({
      ...c,
      alerts: [...(c.alerts ?? []), entry].slice(-AGENT_ALERTS_CAP),
      lastActiveAt: nowIso(),
    }));
    return res.ok ? { ok: true, alertId: entry.id, card: res.card } : res;
  }

  registerWiki(sessionId: string, path: string): { ok: boolean; card?: AgentCard; error?: string } {
    const card = this.deps.registry.cardForSession(sessionId);
    if (!card) return { ok: false, error: `no agent card owns session ${sessionId}` };

    const validated = validateWikiPath(card.projectPath, path);
    if (!validated.ok) return { ok: false, error: validated.error };

    const now = Date.now();
    const res = this.mutateBySession(sessionId, (c) => withImmortalStatus({
      ...c,
      wiki: {
        path: validated.path,
        registeredAt: c.wiki?.registeredAt ?? now,
        updatedAt: now,
      },
      lastActiveAt: nowIso(),
      state: 'active',
    }));
    if (res.ok) logger.debug(`[AGENTS] Card ${card.id} registered wiki '${validated.path}'`);
    return res;
  }

  wikiRootForSession(sessionId: string): { ok: true; root: string; card: AgentCard } | { ok: false; error: string } {
    const card = this.deps.registry.cardForSession(sessionId);
    if (!card) return { ok: false, error: `no agent card owns session ${sessionId}` };
    const resolved = resolveWikiRoot(card.projectPath, card.wiki?.path);
    if (!resolved.ok) return { ok: false, error: resolved.error };
    return { ok: true, root: resolved.root, card };
  }

  projectRootForSession(sessionId: string): { ok: true; root: string; card: AgentCard } | { ok: false; error: string } {
    const card = this.deps.registry.cardForSession(sessionId);
    if (!card) return { ok: false, error: `no agent card owns session ${sessionId}` };
    if (!card.projectPath) return { ok: false, error: 'this session has no project path' };
    return { ok: true, root: card.projectPath, card };
  }

  updateName(sessionId: string, name: string): { ok: boolean; card?: AgentCard; error?: string } {
    const trimmed = (name ?? '').trim();
    if (!trimmed) return { ok: false, error: 'name is required' };
    return this.mutateBySession(sessionId, (c) => ({ ...c, name: trimmed, nameSource: 'agent', lastActiveAt: nowIso() }));
  }

  private mutateBySession(
    sessionId: string,
    mutate: (card: AgentCard) => AgentCard,
  ): { ok: boolean; card?: AgentCard; error?: string } {
    const card = this.deps.registry.cardForSession(sessionId);
    if (!card) return { ok: false, error: `no agent card owns session ${sessionId}` };
    const updated = this.deps.registry.update(card.id, mutate)!;
    this.publish();
    return { ok: true, card: updated };
  }

  markSessionStopped(sessionId: string): void {
    const card = this.deps.registry.cardForSession(sessionId);
    if (!card) return;
    if (card.state === 'archived') return;
    const latest = card.lineage[card.lineage.length - 1];
    if (latest?.sessionId !== sessionId) return;
    this.deps.registry.update(card.id, (c) => ({
      ...c,
      state: 'dormant',
      lineage: closeOpenEpisode(c.lineage, sessionId),
      lastActiveAt: nowIso(),
    }));
    this.publish();
    logger.debug(`[AGENTS] Card ${card.id} → dormant (session ${sessionId} stopped)`);

    if (card.immortal && !card.immortal.gaveUpAt) {
      this.scheduleImmortalRevive(card.id);
    }
  }

  private readonly immortalBackoffMs = [30_000, 120_000, 480_000, 1_800_000];
  private readonly immortalTimers = new Map<string, ReturnType<typeof setTimeout>>();

  private scheduleImmortalRevive(cardId: string): void {
    const existing = this.immortalTimers.get(cardId);
    if (existing) clearTimeout(existing);

    const card = this.deps.registry.get(cardId);
    const attempt = card?.immortal?.reviveAttempts ?? 0;
    const delay = this.immortalBackoffMs[attempt];
    if (delay === undefined) {
      this.deps.registry.update(cardId, (c) => (
        c.immortal ? { ...c, immortal: { ...c.immortal, gaveUpAt: Date.now() } } : c
      ));
      this.publish();
      logger.debug(`[AGENTS] Card ${cardId} immortal revival gave up after ${attempt} attempts`);
      return;
    }

    const timer = setTimeout(() => {
      this.immortalTimers.delete(cardId);
      void this.attemptImmortalRevive(cardId);
    }, delay);
    timer.unref?.();
    this.immortalTimers.set(cardId, timer);
    logger.debug(`[AGENTS] Card ${cardId} immortal revive scheduled in ${delay}ms (attempt ${attempt + 1})`);
  }

  private async attemptImmortalRevive(cardId: string): Promise<void> {
    const card = this.deps.registry.get(cardId);
    if (!card?.immortal || card.immortal.gaveUpAt) return;
    if (card.state === 'archived') return;
    const latest = card.lineage[card.lineage.length - 1];
    if (latest && !latest.endedAt && this.deps.isSessionAlive(latest.sessionId)) return;

    let error: string | null = null;
    try {
      const result = await this.revive({ cardId });
      if (!result.ok) error = result.error ?? 'revive failed';
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }

    if (!error) {
      this.deps.registry.update(cardId, (c) => (
        c.immortal ? { ...c, immortal: { ...c.immortal, reviveAttempts: 0, lastError: null } } : c
      ));
      this.publish();
      logger.debug(`[AGENTS] Card ${cardId} immortal revive OK`);
      return;
    }

    this.deps.registry.update(cardId, (c) => (
      c.immortal
        ? { ...c, immortal: { ...c.immortal, reviveAttempts: c.immortal.reviveAttempts + 1, lastError: error } }
        : c
    ));
    this.publish();
    logger.debug(`[AGENTS] Card ${cardId} immortal revive failed (${error}) — backing off`);
    this.scheduleImmortalRevive(cardId);
  }

  archive(cardId: string): AgentArchiveResult {
    const card = this.deps.registry.get(cardId);
    if (!card) return { ok: false, error: `card ${cardId} not found` };
    const latest = card.lineage[card.lineage.length - 1];
    if (latest && !latest.endedAt && this.deps.isSessionAlive(latest.sessionId)) {
      try {
        this.deps.stopSession(latest.sessionId);
      } catch (error) {
        logger.debug(`[AGENTS] archive: stopSession(${latest.sessionId}) threw:`, error);
      }
    }
    this.deps.registry.update(cardId, (c) => ({
      ...c,
      state: 'archived',
      lineage: latest ? closeOpenEpisode(c.lineage, latest.sessionId) : c.lineage,
      lastActiveAt: nowIso(),
    }));
    this.publish();
    logger.debug(`[AGENTS] Card ${cardId} archived`);
    return { ok: true };
  }

  async setImmortal(cardId: string, enabled: boolean): Promise<{ ok: boolean; error?: string }> {
    const card = this.deps.registry.get(cardId);
    if (!card) return { ok: false, error: `card ${cardId} not found` };

    if (!enabled) {
      this.deps.registry.update(cardId, (c) => {
        const { immortal: _dropped, ...rest } = c;
        return { ...rest, lastActiveAt: nowIso() };
      });
      this.publish();
      logger.debug(`[AGENTS] Card ${cardId} immortal OFF`);
      return { ok: true };
    }

    this.deps.registry.update(cardId, (c) => ({
      ...c,
      immortal: {
        enabledAt: Date.now(),
        status: immortalStatusFor(c),
        reviveAttempts: 0,
        gaveUpAt: null,
        lastError: null,
      },
      lastActiveAt: nowIso(),
    }));
    this.publish();

    const latest = card.lineage[card.lineage.length - 1];
    if (latest && !latest.endedAt && this.deps.isSessionAlive(latest.sessionId)) {
      const encryption = this.deps.getSessionEncryption(latest.sessionId);
      if (encryption) {
        try {
          await injectUserMessage({
            sessionId: latest.sessionId,
            prompt: IMMORTAL_CONTRACT_PROMPT,
            encryption,
            token: this.deps.token,
            sentFrom: `agent-immortal:${cardId}`,
          });
        } catch (error) {
          logger.debug(`[AGENTS] immortal contract injection failed for ${latest.sessionId}:`, error);
        }
      }
    }

    logger.debug(`[AGENTS] Card ${cardId} immortal ON (status=${immortalStatusFor(card)})`);
    return { ok: true };
  }

  refreshImmortalStatus(cardId: string): void {
    const card = this.deps.registry.get(cardId);
    if (!card?.immortal) return;
    const status = immortalStatusFor(card);
    if (status === card.immortal.status) return;
    this.deps.registry.update(cardId, (c) => (
      c.immortal ? { ...c, immortal: { ...c.immortal, status } } : c
    ));
    this.publish();
  }

  async setWorkspace(
    target: { cardId?: string; sessionId?: string },
    workspace: AgentWorkspaceFacet | null,
  ): Promise<{ ok: boolean; error?: string }> {
    const card = target.cardId ? this.deps.registry.get(target.cardId)
      : target.sessionId ? this.deps.registry.cardForSession(target.sessionId) : undefined;
    if (!card) return { ok: false, error: 'No agent card owns that session' };

    this.deps.registry.update(card.id, (c) => {
      const { workspace: _left, ...rest } = c;
      return workspace ? { ...rest, workspace } : rest;
    });
    this.publish();
    logger.debug(`[AGENTS] Card ${card.id} workspace → ${workspace?.path ?? '(none)'}`);
    if (!workspace || card.workspace?.path === workspace.path) return { ok: true };

    const latest = card.lineage[card.lineage.length - 1];
    const encryption = latest ? this.deps.getSessionEncryption(latest.sessionId) : undefined;
    if (!latest || !encryption) return { ok: true };
    try {
      await injectUserMessage({
        sessionId: latest.sessionId,
        prompt: workspaceContext(workspace),
        encryption,
        token: this.deps.token,
        sentFrom: `agent-workspace:${card.id}`,
      });
    } catch (error) {
      logger.debug(`[AGENTS] workspace context injection failed for ${latest.sessionId}:`, error);
    }
    return { ok: true };
  }

  setBackground(
    cardId: string,
    enabled: boolean,
    home?: { tabId?: string | null; tabName?: string | null },
  ): { ok: boolean; error?: string } {
    const card = this.deps.registry.get(cardId);
    if (!card) return { ok: false, error: `card ${cardId} not found` };

    this.deps.registry.update(cardId, (c) => {
      if (!enabled) {
        const { background: _dropped, ...rest } = c;
        return { ...rest, lastActiveAt: nowIso() };
      }
      return {
        ...c,
        background: {
          backgroundedAt: Date.now(),
          homeTabId: home?.tabId ?? null,
          homeTabName: home?.tabName ?? null,
        },
        lastActiveAt: nowIso(),
      };
    });
    this.publish();
    logger.debug(`[AGENTS] Card ${cardId} background ${enabled ? 'ON' : 'OFF'}`);
    return { ok: true };
  }

  private reviveInFlight = new Map<string, Promise<AgentReviveResult>>();

  async revive(params: { cardId: string; provider?: AgentProvider; projectPathOverride?: string; fresh?: boolean }): Promise<AgentReviveResult> {
    const key = params.cardId;
    if (!key) return this.reviveImpl(params);
    const existing = this.reviveInFlight.get(key);
    if (existing) return existing;
    const p = this.reviveImpl(params).finally(() => { this.reviveInFlight.delete(key); });
    this.reviveInFlight.set(key, p);
    return p;
  }

  private async reviveImpl(params: { cardId: string; provider?: AgentProvider; projectPathOverride?: string; fresh?: boolean }): Promise<AgentReviveResult> {
    const card = this.deps.registry.get(params.cardId);
    if (!card) return { ok: false, error: `card ${params.cardId} not found` };

    const latest = card.lineage[card.lineage.length - 1];
    if (!latest) return { ok: false, error: `card ${params.cardId} has no lineage` };
    if (this.deps.isSessionTransitioning?.(latest.sessionId)) {
      return { ok: true, sessionId: latest.sessionId, birth: 'resume' };
    }

    const targetProvider: AgentProvider = params.provider ?? card.provider;
    const providerSwap = targetProvider !== card.provider;
    const overrideDir = params.projectPathOverride && params.projectPathOverride !== card.projectPath;
    if (providerSwap && this.deps.switchProvider && (card.provider === 'claude' || card.provider === 'codex')
      && (targetProvider === 'claude' || targetProvider === 'codex')) {
      if (overrideDir) return { ok: false, error: 'Switch provider before moving this agent to a different project' };
      return this.deps.switchProvider(latest.sessionId, targetProvider);
    }

    if (params.fresh && !latest.endedAt && this.deps.isSessionAlive(latest.sessionId)) {
      try {
        this.deps.stopSession(latest.sessionId);
      } catch (error) {
        logger.debug(`[AGENTS] fresh start: stopSession(${latest.sessionId}) threw:`, error);
      }
    }

    if (params.fresh) {
      logger.debug(`[AGENTS] Card ${card.id} fresh start: rebirth without resume`);
    } else if (!providerSwap && !overrideDir) {
      const warm = await this.deps.resumeSession(latest.sessionId);
      if (warm.ok) {
        this.recordResume(card.id, latest.sessionId, card.provider);
        logger.debug(`[AGENTS] Revived card ${card.id} via warm resume of ${latest.sessionId}`);
        return { ok: true, sessionId: latest.sessionId, birth: 'resume' };
      }
      logger.debug(`[AGENTS] Warm resume of ${latest.sessionId} failed (${warm.error}); falling back to rebirth`);
    } else {
      logger.debug(`[AGENTS] Card ${card.id} revival forces rebirth (providerSwap=${providerSwap}, override=${!!overrideDir})`);
    }

    const directory = params.projectPathOverride || card.projectPath;
    if (!directory) return { ok: false, error: 'card has no projectPath and no override supplied; cannot rebirth' };

    const modelMode = !providerSwap && card.modelMode ? card.modelMode : undefined;
    const spawn = await this.deps.spawnSession({ directory, agent: targetProvider, ...(modelMode ? { modelMode } : {}) });
    if (!spawn.ok || !spawn.sessionId) {
      return { ok: false, error: `rebirth spawn failed: ${spawn.error ?? 'no session id'}` };
    }
    const newSessionId = spawn.sessionId;

    const encryption = this.deps.getSessionEncryption(newSessionId);
    let injected = false;
    if (encryption) {
      try {
        await injectUserMessage({
          sessionId: newSessionId,
          prompt: buildRebirthContext(card),
          encryption,
          token: this.deps.token,
          sentFrom: `agent-revive:${card.id}`,
        });
        injected = true;
      } catch (error) {
        logger.debug(`[AGENTS] rebirth context injection failed for ${newSessionId}:`, error);
      }
    } else {
      logger.debug(`[AGENTS] rebirth: no encryption for new session ${newSessionId}; opening context NOT injected. FLAG.`);
    }

    this.adoptRebirth(card.id, newSessionId, targetProvider, params.projectPathOverride);
    this.deps.registry.update(card.id, (c) => (
      c.immortal ? { ...c, immortal: { ...c.immortal, reviveAttempts: 0, gaveUpAt: null, lastError: null } } : c
    ));
    logger.debug(`[AGENTS] Revived card ${card.id} via rebirth → ${newSessionId} (provider=${targetProvider}, contextInjected=${injected})`);
    return { ok: true, sessionId: newSessionId, birth: 'rebirth' };
  }

  async reviveBySession(sessionId: string): Promise<{ ok: boolean; sessionId?: string; error?: string }> {
    const card = this.deps.registry.cardForSession(sessionId);
    if (!card) {
      const warm = await this.deps.resumeSession(sessionId);
      return warm.ok ? { ok: true, sessionId } : { ok: false, error: warm.error };
    }
    const res = await this.revive({ cardId: card.id });
    return { ok: res.ok, sessionId: res.sessionId, error: res.error };
  }

  async wake(sessionId: string): Promise<{ ok: boolean; error?: string }> {
    const warm = await this.deps.resumeSession(sessionId);
    const card = this.deps.registry.cardForSession(sessionId);
    if (warm.ok && card) this.recordResume(card.id, sessionId, card.provider);
    return warm;
  }

  private recordResume(cardId: string, sessionId: string, provider: AgentProvider): void {
    this.deps.registry.update(cardId, (c) => ({
      ...c,
      provider,
      state: 'active',
      lastActiveAt: nowIso(),
      lineage: [
        ...closeOpenEpisode(c.lineage, sessionId),
        { sessionId, provider, startedAt: nowIso(), endedAt: null, birth: 'resume' as AgentBirth },
      ],
    }));
    this.publish();
  }

  private adoptRebirth(cardId: string, newSessionId: string, provider: AgentProvider, projectPathOverride?: string): void {
    const transient = this.deps.registry.cardForSession(newSessionId);
    if (transient && transient.id !== cardId) {
      this.deps.registry.delete(transient.id);
    }
    this.deps.registry.update(cardId, (c) => ({
      ...c,
      provider,
      projectPath: projectPathOverride || c.projectPath,
      state: 'active',
      lastActiveAt: nowIso(),
      lineage: [
        ...c.lineage.map((e) => (e.endedAt ? e : { ...e, endedAt: nowIso() })),
        { sessionId: newSessionId, provider, startedAt: nowIso(), endedAt: null, birth: 'rebirth' as AgentBirth },
      ],
    }));
    this.publish();
  }
}

function closeOpenEpisode(lineage: AgentCard['lineage'], sessionId: string): AgentCard['lineage'] {
  return lineage.map((e) => (e.sessionId === sessionId && !e.endedAt ? { ...e, endedAt: nowIso() } : e));
}

export { AgentCardSchema };
