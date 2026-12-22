import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { AgentCard } from '@slopus/happy-wire';

let store: unknown[] = [];
vi.mock('@/persistence', () => ({
  readPersistedAgents: () => store,
  writePersistedAgents: (agents: unknown[]) => { store = agents; },
}));

const injectMock = { fn: vi.fn(async (..._args: any[]) => {}) };
vi.mock('../loops/inject', () => ({ injectUserMessage: (...args: any[]) => injectMock.fn(...args) }));

import { AgentRegistry } from './registry';
import { AgentManager, type AgentManagerDeps } from './manager';

const DET = { provider: 'claude', projectPath: '/repo/acme', machineId: 'mach-1', name: 'acme agent' };

function makeManager(overrides: Partial<AgentManagerDeps> = {}) {
  const registry = new AgentRegistry();
  const deps: AgentManagerDeps = {
    registry,
    machineId: 'mach-1',
    token: 'tok',
    isSessionAlive: () => true,
    getSessionEncryption: () => ({ encryptionKey: new Uint8Array([1, 2, 3]), encryptionVariant: 'legacy' }),
    resumeSession: vi.fn(async () => ({ ok: true })),
    spawnSession: vi.fn(async () => ({ ok: true, sessionId: 'sess-reborn' })),
    stopSession: vi.fn(() => true),
    publish: vi.fn(),
    ...overrides,
  };
  return { manager: new AgentManager(deps), deps, registry };
}

beforeEach(() => { store = []; injectMock.fn.mockClear(); });

describe('AgentManager card creation', () => {
  it('does not let automatic revival spawn a second runtime during provider switching', async () => {
    const { manager, deps } = makeManager({ isSessionTransitioning: () => true });
    const card = manager.ensureCardForSession('sess-1', DET);
    await expect(manager.revive({ cardId: card.id })).resolves.toMatchObject({ ok: true, sessionId: 'sess-1' });
    expect(deps.resumeSession).not.toHaveBeenCalled();
    expect(deps.spawnSession).not.toHaveBeenCalled();
  });
  it('routes cross-provider revival through the same-conversation handoff when available', async () => {
    const switchProvider = vi.fn(async () => ({ ok: true, sessionId: 'sess-1', birth: 'rebirth' as const }));
    const { manager, deps } = makeManager({ switchProvider });
    const card = manager.ensureCardForSession('sess-1', DET);
    await expect(manager.revive({ cardId: card.id, provider: 'codex' })).resolves.toMatchObject({ ok: true, sessionId: 'sess-1' });
    expect(switchProvider).toHaveBeenCalledWith('sess-1', 'codex');
    expect(deps.spawnSession).not.toHaveBeenCalled();
  });
  it('auto-creates a card with deterministic fields + a new-birth lineage', () => {
    const { manager, deps } = makeManager();
    const card = manager.ensureCardForSession('sess-1', DET);
    expect(card.provider).toBe('claude');
    expect(card.projectPath).toBe('/repo/acme');
    expect(card.machineId).toBe('mach-1');
    expect(card.name).toBe('acme agent');
    expect(card.state).toBe('active');
    expect(card.filesTouched).toEqual([]);
    expect(card.lineage).toHaveLength(1);
    expect(card.lineage[0]).toMatchObject({ sessionId: 'sess-1', birth: 'new', endedAt: null });
    expect(deps.publish).toHaveBeenCalled();
  });

  it('re-reporting the same session refreshes, does not duplicate', () => {
    const { manager, registry } = makeManager();
    const a = manager.ensureCardForSession('sess-1', DET);
    const b = manager.ensureCardForSession('sess-1', DET);
    expect(a.id).toBe(b.id);
    expect(registry.all()).toHaveLength(1);
    expect(b.lineage).toHaveLength(1);
  });

  it('maps unknown flavor onto claude at the card level (flagged)', () => {
    const { manager } = makeManager();
    const card = manager.ensureCardForSession('sess-g', { ...DET, provider: 'gemini' });
    expect(card.provider).toBe('claude');
    expect(card.lineage[0].provider).toBe('gemini');
  });
});

describe('AgentManager charter/digest/name writes', () => {
  it('resolves session → card and sets fields', () => {
    const { manager } = makeManager();
    manager.ensureCardForSession('sess-1', DET);
    expect(manager.updateCharter('sess-1', 'I own the loops daemon').ok).toBe(true);
    expect(manager.updateDigest('sess-1', 'did X; open: Y').ok).toBe(true);
    expect(manager.updateName('sess-1', 'loops agent').ok).toBe(true);
    const card = manager.snapshot()[0];
    expect(card.charter).toBe('I own the loops daemon');
    expect(card.digest).toBe('did X; open: Y');
    expect(card.name).toBe('loops agent');
  });

  it('fails cleanly for an unknown session', () => {
    const { manager } = makeManager();
    const res = manager.updateCharter('nope', 'x');
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/no agent card/);
  });
});

describe('AgentManager sageWiki facet (register_wiki)', () => {
  it('registers a relative wiki path onto the owning card', () => {
    const { manager } = makeManager();
    manager.ensureCardForSession('sess-1', DET);
    const before = Date.now();
    const res = manager.registerWiki('sess-1', 'wiki');
    expect(res.ok).toBe(true);
    const card = manager.snapshot()[0];
    expect(card.wiki?.path).toBe('wiki');
    expect(card.wiki!.registeredAt).toBeGreaterThanOrEqual(before);
    expect(card.wiki!.updatedAt).toBeGreaterThanOrEqual(card.wiki!.registeredAt);
  });

  it('re-registration refreshes updatedAt only — registeredAt is stable', async () => {
    const { manager } = makeManager();
    manager.ensureCardForSession('sess-1', DET);
    manager.registerWiki('sess-1', 'wiki');
    const first = manager.snapshot()[0].wiki!;
    await new Promise((r) => setTimeout(r, 5));
    manager.registerWiki('sess-1', 'wiki');
    const second = manager.snapshot()[0].wiki!;
    expect(second.registeredAt).toBe(first.registeredAt);
    expect(second.updatedAt).toBeGreaterThan(first.updatedAt);
  });

  it('rejects absolute paths, traversal, and over-cap paths', () => {
    const { manager } = makeManager();
    manager.ensureCardForSession('sess-1', DET);
    expect(manager.registerWiki('sess-1', '/etc').ok).toBe(false);
    expect(manager.registerWiki('sess-1', '../elsewhere').ok).toBe(false);
    expect(manager.registerWiki('sess-1', 'wiki/../../etc').ok).toBe(false);
    expect(manager.registerWiki('sess-1', 'w'.repeat(300)).ok).toBe(false);
    expect(manager.snapshot()[0].wiki).toBeUndefined();
  });

  it('fails cleanly for an unknown session', () => {
    const { manager } = makeManager();
    const res = manager.registerWiki('nope', 'wiki');
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/no agent card/);
  });

  it('wikiRootForSession refuses a card with no registered wiki', () => {
    const { manager } = makeManager();
    manager.ensureCardForSession('sess-1', DET);
    const res = manager.wikiRootForSession('sess-1');
    expect(res.ok).toBe(false);
    expect((res as any).error).toMatch(/no registered wiki/);
  });

  it('wikiRootForSession refuses an unknown session', () => {
    const { manager } = makeManager();
    const res = manager.wikiRootForSession('ghost');
    expect(res.ok).toBe(false);
  });

  it('wikiRootForSession resolves a real on-disk wiki folder', () => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'wiki-mgr-')));
    mkdirSync(join(project, 'wiki'));
    try {
      const { manager } = makeManager();
      manager.ensureCardForSession('sess-1', { ...DET, projectPath: project });
      expect(manager.registerWiki('sess-1', 'wiki').ok).toBe(true);
      const res = manager.wikiRootForSession('sess-1');
      expect(res.ok).toBe(true);
      expect((res as any).root).toBe(join(project, 'wiki'));
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });
});

describe('AgentManager lifecycle', () => {
  it('stop → dormant + closes the open episode', () => {
    const { manager } = makeManager();
    manager.ensureCardForSession('sess-1', DET);
    manager.markSessionStopped('sess-1');
    const card = manager.snapshot()[0];
    expect(card.state).toBe('dormant');
    expect(card.lineage[0].endedAt).not.toBeNull();
  });

  it('archive kills a live session and keeps the card', () => {
    const { manager, deps } = makeManager();
    const card = manager.ensureCardForSession('sess-1', DET);
    const res = manager.archive(card.id);
    expect(res.ok).toBe(true);
    expect(deps.stopSession).toHaveBeenCalledWith('sess-1');
    expect(manager.snapshot()[0].state).toBe('archived');
    expect(manager.snapshot()).toHaveLength(1);
  });
});

describe('AgentManager revival policy', () => {
  it('warm resume by default: same session, resume-birth lineage', async () => {
    const { manager, deps } = makeManager();
    const card = manager.ensureCardForSession('sess-1', DET);
    const res = await manager.revive({ cardId: card.id });
    expect(res).toMatchObject({ ok: true, sessionId: 'sess-1', birth: 'resume' });
    expect(deps.resumeSession).toHaveBeenCalledWith('sess-1');
    const updated = manager.snapshot()[0];
    expect(updated.lineage.map((e) => e.birth)).toEqual(['new', 'resume']);
    expect(updated.lineage[0].endedAt).not.toBeNull();
  });

  it('resume-impossible → cold rebirth: fresh session, injected context, rebirth lineage', async () => {
    const resumeSession = vi.fn(async () => ({ ok: false, error: 'session file missing' }));
    const { manager, deps } = makeManager({ resumeSession });
    const card = manager.ensureCardForSession('sess-1', DET);
    manager.updateCharter('sess-1', 'CHARTER-TEXT');
    manager.updateDigest('sess-1', 'DIGEST-TEXT');

    const res = await manager.revive({ cardId: card.id });
    expect(res).toMatchObject({ ok: true, sessionId: 'sess-reborn', birth: 'rebirth' });
    expect(deps.spawnSession).toHaveBeenCalledWith({ directory: '/repo/acme', agent: 'claude' });
    const injected = injectMock.fn.mock.calls[0][0];
    expect(injected.sessionId).toBe('sess-reborn');
    expect(injected.prompt).toContain('CHARTER-TEXT');
    expect(injected.prompt).toContain('DIGEST-TEXT');
    expect(injected.sentFrom).toBe(`agent-revive:${card.id}`);

    const updated = manager.snapshot()[0];
    expect(updated.lineage.map((e) => e.birth)).toEqual(['new', 'rebirth']);
    expect(updated.lineage[1].sessionId).toBe('sess-reborn');
  });

  it('provider swap forces rebirth without attempting warm resume', async () => {
    const resumeSession = vi.fn(async () => ({ ok: true }));
    const { manager, deps } = makeManager({ resumeSession });
    const card = manager.ensureCardForSession('sess-1', DET);
    const res = await manager.revive({ cardId: card.id, provider: 'codex' });
    expect(res).toMatchObject({ ok: true, birth: 'rebirth' });
    expect(resumeSession).not.toHaveBeenCalled();
    expect(deps.spawnSession).toHaveBeenCalledWith({ directory: '/repo/acme', agent: 'codex' });
    const updated = manager.snapshot()[0];
    expect(updated.provider).toBe('codex');
  });

  it('rebirth adopts the transient card the webhook created for the new session', async () => {
    const resumeSession = vi.fn(async () => ({ ok: false, error: 'x' }));
    const { manager, registry } = makeManager({ resumeSession });
    const card = manager.ensureCardForSession('sess-1', DET);
    manager.ensureCardForSession('sess-reborn', { ...DET, name: 'transient' });
    expect(registry.all()).toHaveLength(2);
    await manager.revive({ cardId: card.id });
    expect(registry.all()).toHaveLength(1);
    expect(registry.cardForSession('sess-reborn')!.id).toBe(card.id);
  });

  it('reviveBySession resolves the owning card and returns the live session', async () => {
    const { manager } = makeManager();
    manager.ensureCardForSession('sess-1', DET);
    const res = await manager.reviveBySession('sess-1');
    expect(res).toMatchObject({ ok: true, sessionId: 'sess-1' });
  });
});

describe('AgentManager wake (a message reached a sleeping session)', () => {
  it('warm-resumes the same session and reopens its episode', async () => {
    const { manager, deps } = makeManager();
    manager.ensureCardForSession('sess-1', DET);
    manager.markSessionStopped('sess-1');

    expect(await manager.wake('sess-1')).toEqual({ ok: true });
    expect(deps.resumeSession).toHaveBeenCalledWith('sess-1');
    expect(manager.snapshot()[0]).toMatchObject({ state: 'active' });
    expect(manager.snapshot()[0].lineage.map((e) => e.birth)).toEqual(['new', 'resume']);
  });

  it('never rebirths: a new session id would leave the message unanswered in the old one', async () => {
    const resumeSession = vi.fn(async () => ({ ok: false, error: 'session file missing' }));
    const { manager, deps } = makeManager({ resumeSession });
    manager.ensureCardForSession('sess-1', DET);
    manager.markSessionStopped('sess-1');

    expect(await manager.wake('sess-1')).toEqual({ ok: false, error: 'session file missing' });
    expect(deps.spawnSession).not.toHaveBeenCalled();
    expect(manager.snapshot()[0].state).toBe('dormant');
  });
});

describe('AgentRegistry filesTouched ring', () => {
  it('dedupes and caps most-recent-last', () => {
    const card = { filesTouched: ['a', 'b'] } as AgentCard;
    const out = AgentRegistry.appendFilesTouched(card, ['b', 'c']);
    expect(out).toEqual(['a', 'b', 'c']);
  });
});

describe('sageImmortal — the mark, its contract, and its honesty', () => {
    it('enabling injects the contract into the live session and starts PENDING', async () => {
        const { manager, registry } = makeManager();
        const card = manager.ensureCardForSession('sess-1', DET);

        await manager.setImmortal(card.id, true);

        const marked = registry.get(card.id)!;
        expect(marked.immortal).toBeTruthy();
        expect(marked.immortal!.status).toBe('pending');
        expect(marked.immortal!.reviveAttempts).toBe(0);
        expect(injectMock.fn).toHaveBeenCalledTimes(1);
        const prompt = injectMock.fn.mock.calls[0][0].prompt as string;
        expect(prompt).toContain('IMMORTAL');
        expect(prompt).toContain('update_charter');
        expect(prompt).toContain('register_wiki');
        expect(prompt).toContain('scoped subfolder');
    });

    it('flips PENDING → READY only once BOTH charter and wiki exist', async () => {
        const { manager, registry } = makeManager();
        const card = manager.ensureCardForSession('sess-1', DET);
        await manager.setImmortal(card.id, true);

        manager.updateCharter('sess-1', 'I own the relationships layer.');
        expect(registry.get(card.id)!.immortal!.status).toBe('pending');

        const dir = realpathSync(mkdtempSync(join(tmpdir(), 'immortal-')));
        mkdirSync(join(dir, 'wiki'), { recursive: true });
        const scoped = makeManager({ registry });
        void scoped;
        registry.update(card.id, (c) => ({ ...c, projectPath: dir }));
        manager.registerWiki('sess-1', 'wiki');

        expect(registry.get(card.id)!.immortal!.status).toBe('ready');
        rmSync(dir, { recursive: true, force: true });
    });

    it('disabling drops the facet entirely (back to an ordinary session)', async () => {
        const { manager, registry } = makeManager();
        const card = manager.ensureCardForSession('sess-1', DET);
        await manager.setImmortal(card.id, true);
        await manager.setImmortal(card.id, false);
        expect(registry.get(card.id)!.immortal).toBeUndefined();
    });

    it('an UNMARKED agent dying stays dead — no auto-revival', () => {
        const { manager, deps } = makeManager({ isSessionAlive: () => false });
        const card = manager.ensureCardForSession('sess-1', DET);
        manager.markSessionStopped('sess-1');
        expect(deps.registry.get(card.id)!.state).toBe('dormant');
        expect(deps.spawnSession).not.toHaveBeenCalled();
        expect(deps.resumeSession).not.toHaveBeenCalled();
    });

    it('a MARKED agent dying schedules an auto-revival, and a win resets the counter', async () => {
        vi.useFakeTimers();
        try {
            const { manager, registry, deps } = makeManager({ isSessionAlive: () => false });
            const card = manager.ensureCardForSession('sess-1', DET);
            await manager.setImmortal(card.id, true);

            manager.markSessionStopped('sess-1');
            expect(deps.resumeSession).not.toHaveBeenCalled();

            await vi.advanceTimersByTimeAsync(30_000);
            const attempted = (deps.resumeSession as any).mock.calls.length
                + (deps.spawnSession as any).mock.calls.length;
            expect(attempted).toBeGreaterThan(0);
            expect(registry.get(card.id)!.immortal!.reviveAttempts).toBe(0);
            expect(registry.get(card.id)!.immortal!.gaveUpAt).toBeFalsy();
        } finally {
            vi.useRealTimers();
        }
    });

    it('gives up after the capped backoff and goes dormant with a reason', async () => {
        vi.useFakeTimers();
        try {
            const { manager, registry } = makeManager({
                isSessionAlive: () => false,
                resumeSession: vi.fn(async () => ({ ok: false, error: 'machine offline' })),
                spawnSession: vi.fn(async () => ({ ok: false, error: 'machine offline' })),
            });
            const card = manager.ensureCardForSession('sess-1', DET);
            await manager.setImmortal(card.id, true);
            manager.markSessionStopped('sess-1');

            for (const ms of [30_000, 120_000, 480_000, 1_800_000]) {
                await vi.advanceTimersByTimeAsync(ms);
            }

            const after = registry.get(card.id)!;
            expect(after.immortal!.reviveAttempts).toBe(4);
            expect(after.immortal!.gaveUpAt).toBeTruthy();
            expect(after.immortal!.lastError).toContain('offline');
            expect(after.state).toBe('dormant');
        } finally {
            vi.useRealTimers();
        }
    });
});

describe('charter provenance + auto writes', () => {
    it('MCP updateCharter/updateDigest stamp source=agent', () => {
        const { manager, registry } = makeManager();
        manager.ensureCardForSession('sess-1', DET);
        manager.updateCharter('sess-1', 'I own the roster');
        manager.updateDigest('sess-1', 'did things');
        const card = registry.cardForSession('sess-1')!;
        expect(card.charterSource).toBe('agent');
        expect(card.digestSource).toBe('agent');
    });

    it('autoUpdateCard refreshes a derived name and owns the tags, but never an agent-chosen name', () => {
        const { manager, registry } = makeManager();
        manager.ensureCardForSession('sess-1', DET);
        const card = registry.cardForSession('sess-1')!;
        expect(card.nameSource).toBe('auto');
        const res = manager.autoUpdateCard(card.id, { charter: 'c', digest: 'd', name: 'Search index & ranking', tags: ['revenue', 'ranking'] });
        expect(res.wrote).toEqual(['charter', 'digest', 'name', 'tags']);
        expect(registry.get(card.id)!.name).toBe('Search index & ranking');
        expect(registry.get(card.id)!.tags).toEqual(['revenue', 'ranking']);
        expect(registry.get(card.id)!.tagsSource).toBe('auto');
        manager.updateName('sess-1', 'Search Master');
        expect(registry.get(card.id)!.nameSource).toBe('agent');
        const res2 = manager.autoUpdateCard(card.id, { name: 'Something else', tags: ['search'] });
        expect(res2.wrote).toEqual(['tags']);
        expect(registry.get(card.id)!.name).toBe('Search Master');
    });

    it('a pre-provenance card is renamed only when its name is the bare basename', () => {
        const { manager, registry } = makeManager();
        manager.ensureCardForSession('sess-1', { ...DET, name: undefined });
        const card = registry.cardForSession('sess-1')!;
        expect(card.name).toBe('acme');
        registry.update(card.id, (c) => ({ ...c, nameSource: undefined }));
        expect(manager.autoUpdateCard(card.id, { name: 'Payments and billing' }).wrote).toEqual(['name']);
        registry.update(card.id, (c) => ({ ...c, name: 'Hand-written title', nameSource: undefined }));
        expect(manager.autoUpdateCard(card.id, { name: 'Nope' }).wrote).toEqual([]);
    });

    it('autoUpdateCard fills empty fields, stamps source=auto + autoUpdatedAt, and does not touch lastActiveAt/state', () => {
        const { manager, registry } = makeManager();
        manager.ensureCardForSession('sess-1', DET);
        const before = registry.cardForSession('sess-1')!;
        const res = manager.autoUpdateCard(before.id, { charter: 'seeded', digest: 'auto digest' });
        expect(res.ok).toBe(true);
        expect(res.wrote).toEqual(['charter', 'digest']);
        const after = registry.get(before.id)!;
        expect(after.charterSource).toBe('auto');
        expect(after.digestSource).toBe('auto');
        expect(after.autoUpdatedAt).toBeTruthy();
        expect(after.lastActiveAt).toBe(before.lastActiveAt);
        expect(after.state).toBe(before.state);
    });

    it('autoUpdateCard never overwrites agent-written text, but refreshes its own', () => {
        const { manager, registry } = makeManager();
        manager.ensureCardForSession('sess-1', DET);
        manager.updateCharter('sess-1', 'agent charter');
        const card = registry.cardForSession('sess-1')!;
        const res = manager.autoUpdateCard(card.id, { charter: 'auto charter', digest: 'auto digest' });
        expect(res.wrote).toEqual(['digest']);
        expect(registry.get(card.id)!.charter).toBe('agent charter');
        const res2 = manager.autoUpdateCard(card.id, { digest: 'auto digest v2' });
        expect(res2.wrote).toEqual(['digest']);
        expect(registry.get(card.id)!.digest).toBe('auto digest v2');
    });

    it('treats absent-source non-empty text as agent-written (historical cards)', () => {
        const { manager, registry } = makeManager();
        manager.ensureCardForSession('sess-1', DET);
        const card = registry.cardForSession('sess-1')!;
        registry.update(card.id, (c) => ({ ...c, charter: 'old hand-written', charterSource: undefined }));
        const res = manager.autoUpdateCard(card.id, { charter: 'auto' });
        expect(res.wrote).toEqual([]);
        expect(registry.get(card.id)!.charter).toBe('old hand-written');
    });

    it('stamp:false skips autoUpdatedAt (deterministic seed must not delay the first summarize)', () => {
        const { manager, registry } = makeManager();
        manager.ensureCardForSession('sess-1', DET);
        const card = registry.cardForSession('sess-1')!;
        manager.autoUpdateCard(card.id, { charter: 'seed' }, { stamp: false });
        expect(registry.get(card.id)!.autoUpdatedAt).toBeUndefined();
    });

    it('truncates over-cap auto text instead of rejecting', () => {
        const { manager, registry } = makeManager();
        manager.ensureCardForSession('sess-1', DET);
        const card = registry.cardForSession('sess-1')!;
        const res = manager.autoUpdateCard(card.id, { digest: 'x'.repeat(10_000) });
        expect(res.ok).toBe(true);
        expect(registry.get(card.id)!.digest.length).toBeLessThanOrEqual(8192);
    });

    it('raiseAlert appends onto the owning card with generated id + info default', () => {
        const { manager, registry, deps } = makeManager();
        manager.ensureCardForSession('sess-1', DET);
        const res = manager.raiseAlert('sess-1', { title: 'done', body: 'shipped it' });
        expect(res.ok).toBe(true);
        expect(res.alertId).toBeTruthy();
        const card = registry.cardForSession('sess-1')!;
        expect(card.alerts).toHaveLength(1);
        expect(card.alerts![0]).toMatchObject({ sessionId: 'sess-1', title: 'done', severity: 'info' });
        expect(deps.publish).toHaveBeenCalled();
    });

    it('raiseAlert caps the ring at 5, dropping the oldest', () => {
        const { manager, registry } = makeManager();
        manager.ensureCardForSession('sess-1', DET);
        for (let i = 0; i < 6; i++) manager.raiseAlert('sess-1', { title: `a${i}`, body: 'b' });
        const alerts = registry.cardForSession('sess-1')!.alerts!;
        expect(alerts).toHaveLength(5);
        expect(alerts[0].title).toBe('a1');
        expect(alerts[4].title).toBe('a5');
    });

    it('raiseAlert truncates oversized title/body instead of rejecting', () => {
        const { manager, registry } = makeManager();
        manager.ensureCardForSession('sess-1', DET);
        const res = manager.raiseAlert('sess-1', { title: 't'.repeat(500), body: 'b'.repeat(10_000), severity: 'warning' });
        expect(res.ok).toBe(true);
        const alert = registry.cardForSession('sess-1')!.alerts![0];
        expect(alert.title.length).toBe(120);
        expect(alert.body.length).toBe(200);
        expect(alert.severity).toBe('warning');
    });

    it('raiseAlert errors cleanly for an unknown session', () => {
        const { manager } = makeManager();
        const res = manager.raiseAlert('nope', { title: 't', body: 'b' });
        expect(res.ok).toBe(false);
        expect(res.error).toMatch(/no agent card/);
    });

    it('an auto charter satisfies the immortal contract charter requirement', async () => {
        const { manager, registry } = makeManager();
        const card = manager.ensureCardForSession('sess-1', DET);
        await manager.setImmortal(card.id, true);
        manager.registerWiki('sess-1', 'wiki');
        expect(registry.get(card.id)!.immortal!.status).toBe('pending');
        manager.autoUpdateCard(card.id, { charter: 'seeded mission' });
        expect(registry.get(card.id)!.immortal!.status).toBe('ready');
    });
});

describe('AgentManager workspace membership', () => {
  const NORTHWIND = { path: '/repo/acme/workspaces/northwind', name: 'Northwind' };

  it('joining records the workspace and tells the agent where the shared folder is', async () => {
    const { manager } = makeManager();
    manager.ensureCardForSession('sess-1', DET);

    expect(await manager.setWorkspace({ sessionId: 'sess-1' }, NORTHWIND)).toEqual({ ok: true });
    expect(manager.snapshot()[0].workspace).toEqual(NORTHWIND);
    expect(injectMock.fn).toHaveBeenCalledTimes(1);
    const sent = injectMock.fn.mock.calls[0][0];
    expect(sent.sessionId).toBe('sess-1');
    expect(sent.prompt).toContain('"Northwind" workspace');
    expect(sent.prompt).toContain('/repo/acme/workspaces/northwind');
    expect(sent.prompt).toContain('CHARTER.md');
    expect(sent.prompt).toContain('BOARD.md');
  });

  it('joining the same workspace again says nothing twice; leaving says nothing at all', async () => {
    const { manager } = makeManager();
    const card = manager.ensureCardForSession('sess-1', DET);
    await manager.setWorkspace({ cardId: card.id }, NORTHWIND);
    await manager.setWorkspace({ cardId: card.id }, NORTHWIND);
    expect(injectMock.fn).toHaveBeenCalledTimes(1);

    expect(await manager.setWorkspace({ cardId: card.id }, null)).toEqual({ ok: true });
    expect(manager.snapshot()[0].workspace).toBeUndefined();
    expect(injectMock.fn).toHaveBeenCalledTimes(1);
  });

  it('a reborn agent is told about its workspace again', async () => {
    const resumeSession = vi.fn(async () => ({ ok: false, error: 'session file missing' }));
    const { manager } = makeManager({ resumeSession });
    const card = manager.ensureCardForSession('sess-1', DET);
    await manager.setWorkspace({ cardId: card.id }, NORTHWIND);
    injectMock.fn.mockClear();

    await manager.revive({ cardId: card.id });
    expect(injectMock.fn.mock.calls[0][0].prompt).toContain('"Northwind" workspace');
  });

  it('refuses a session no card owns', async () => {
    const { manager } = makeManager();
    expect((await manager.setWorkspace({ sessionId: 'nobody' }, NORTHWIND)).ok).toBe(false);
  });
});

describe('rebirth', () => {
  it('a rebirth keeps the model the agent was running on', async () => {
    const spawnSession = vi.fn(async () => ({ ok: true, sessionId: 'sess-reborn' }));
    const { manager } = makeManager({ spawnSession, resumeSession: vi.fn(async () => ({ ok: false, error: 'gone' })) });
    const card = manager.ensureCardForSession('sess-1', DET);
    manager.setModelMode('sess-1', 'claude-fable-5-2');

    await manager.revive({ cardId: card.id });
    expect(spawnSession).toHaveBeenCalledWith({ directory: card.projectPath, agent: 'claude', modelMode: 'claude-fable-5-2' });
  });
});

