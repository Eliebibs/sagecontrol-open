import { describe, expect, it, vi } from 'vitest';
import { CharterEngine } from './charterEngine';
import type { AgentCard } from '@slopus/happy-wire';

function card(over: Partial<AgentCard>): AgentCard {
  return {
    id: 'c1', name: 'a', charter: '', digest: '', machineId: 'm', projectPath: '/p',
    provider: 'claude', lineage: [{ sessionId: 's1', provider: 'claude', startedAt: '2026-09-01T00:00:00Z', endedAt: null, birth: 'new' }],
    filesTouched: [], lastActiveAt: '2026-09-01T00:00:00Z', state: 'active', tags: [], ...over,
  };
}
const input = (messageCount: number, firstUserPrompt = 'fix the roster') =>
  ({ input: { firstUserPrompt, tail: 'USER: fix the roster', messageCount }, mtimeMs: 5_000 });

function build(cards: AgentCard[], opts: {
  transcript?: (sid: string) => ReturnType<typeof input> | null;
  summarize?: (p: string) => Promise<string | null>;
  now?: () => number;
} = {}) {
  const writes: Array<{ id: string; text: { charter?: string; digest?: string }; opts?: { stamp?: boolean } }> = [];
  const engine = new CharterEngine({
    listCards: () => cards,
    autoUpdate: (id, text, o) => { writes.push({ id, text, opts: o }); return { ok: true, wrote: Object.keys(text) as Array<'charter' | 'digest'> }; },
    readTranscript: opts.transcript ?? ((sid) => (sid === 's1' ? input(3) : null)),
    summarize: opts.summarize ?? (async () => null),
    now: opts.now ?? (() => 10_000),
  });
  return { engine, writes };
}

describe('CharterEngine', () => {
  it('seeds an empty charter deterministically, without stamping autoUpdatedAt', async () => {
    const { engine, writes } = build([card({})]);
    await engine.tick();
    expect(writes).toEqual([{ id: 'c1', text: { charter: 'fix the roster' }, opts: { stamp: false } }]);
  });

  it('never seeds over an agent-written charter', async () => {
    const { engine, writes } = build([card({ charter: 'mine', charterSource: 'agent' })]);
    await engine.tick();
    expect(writes).toEqual([]);
  });

  it('summarizes an active card once past the message threshold', async () => {
    const summarize = vi.fn(async () => '{"charter":"owns roster search","digest":"did: things\\nopen: more"}');
    const { engine, writes } = build([card({})], { transcript: () => input(25), summarize });
    await engine.tick();
    expect(summarize).toHaveBeenCalledOnce();
    expect(writes.find((w) => w.text.digest)).toBeTruthy();
  });

  it('summarizes at most one card per tick, picking the freshest transcript', async () => {
    const summarize = vi.fn(async () => '{"charter":"c","digest":"d"}');
    const c2 = card({ id: 'c2', lineage: [{ sessionId: 's2', provider: 'claude', startedAt: '2026-09-01T00:00:00Z', endedAt: null, birth: 'new' }] });
    const { engine } = build([card({}), c2], {
      transcript: (sid) => ({ ...input(25), mtimeMs: sid === 's2' ? 9_000 : 5_000 }),
      summarize,
    });
    await engine.tick();
    expect(summarize).toHaveBeenCalledOnce();
  });

  it('skips summarize when the transcript has not changed since the last auto write', async () => {
    const summarize = vi.fn(async () => '{"charter":"c","digest":"d"}');
    const c = card({ charter: 'seed', charterSource: 'auto', autoUpdatedAt: new Date(8_000).toISOString() });
    const { engine } = build([c], { transcript: () => input(25), summarize, now: () => 10_000_000 });
    await engine.tick();
    expect(summarize).not.toHaveBeenCalled();
  });

  it('respects the 30-minute cooldown', async () => {
    const summarize = vi.fn(async () => '{"charter":"c","digest":"d"}');
    const c = card({ charter: 'seed', charterSource: 'auto', autoUpdatedAt: new Date(1_000).toISOString() });
    const { engine } = build([c], { transcript: () => ({ ...input(25), mtimeMs: 600_001 }), summarize, now: () => 601_000 });
    await engine.tick();
    expect(summarize).not.toHaveBeenCalled();
  });

  it('backs off a card whose summarize failed, and retries after the backoff', async () => {
    let now = 10_000;
    const summarize = vi.fn(async () => null);
    const { engine } = build([card({})], { transcript: () => input(25), summarize, now: () => now });
    await engine.tick();
    expect(summarize).toHaveBeenCalledTimes(1);
    await engine.tick();
    expect(summarize).toHaveBeenCalledTimes(1);
    now += 11 * 60_000;
    await engine.tick();
    expect(summarize).toHaveBeenCalledTimes(2);
  });
});
