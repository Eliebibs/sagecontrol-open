import { describe, expect, it } from 'vitest';
import { buildSections, rankCommands, scoreCommand, scoreToken } from './rank';
import type { Command } from './types';

const cmd = (id: string, title: string, extra: Partial<Command> = {}): Command => ({
    id, title, group: 'Actions', action: () => {}, ...extra,
});

describe('scoreToken', () => {
    it('ranks prefix > word start > substring', () => {
        const prefix = scoreToken('log', 'Login page')!;
        const word = scoreToken('log', 'Open log viewer')!;
        const sub = scoreToken('log', 'Catalog')!;
        expect(prefix).toBeGreaterThan(word);
        expect(word).toBeGreaterThan(sub);
    });
    it('is case-insensitive and null when absent', () => {
        expect(scoreToken('NEW', 'new agent')).not.toBeNull();
        expect(scoreToken('zzz', 'new agent')).toBeNull();
    });
});

describe('scoreCommand', () => {
    it('requires every word to match somewhere', () => {
        const c = cmd('a', 'Switch to acme', { subtitle: 'Space' });
        expect(scoreCommand('switch acme', c)).not.toBeNull();
        expect(scoreCommand('switch nothing', c)).toBeNull();
    });
    it('matches hidden keywords below title hits', () => {
        const hidden = cmd('h', 'Machines', { keywords: 'daemon host' });
        const titled = cmd('t', 'Daemon');
        expect(scoreCommand('daemon', hidden)).not.toBeNull();
        expect(scoreCommand('daemon', titled)!).toBeGreaterThan(scoreCommand('daemon', hidden)!);
    });
});

describe('rankCommands', () => {
    const list = [cmd('sub', 'Catalog'), cmd('word', 'Open log viewer'), cmd('pre', 'Log out')];
    it('orders by tier', () => {
        expect(rankCommands('log', list).map((c) => c.id)).toEqual(['pre', 'word', 'sub']);
    });
    it('recency breaks ties inside a tier but cannot beat a tier', () => {
        const ties = [cmd('a', 'Log alpha'), cmd('b', 'Log beta')];
        expect(rankCommands('log', ties, ['b']).map((c) => c.id)).toEqual(['b', 'a']);
        expect(rankCommands('log', list, ['sub']).map((c) => c.id)[0]).toBe('pre');
    });
    it('keeps input order for equal scores', () => {
        const ties = [cmd('a', 'Log alpha'), cmd('b', 'Log alpha')];
        expect(rankCommands('log', ties).map((c) => c.id)).toEqual(['a', 'b']);
    });
});

describe('buildSections', () => {
    const base = {
        recentLabel: 'Recent', needsYouGroup: 'Needs you',
    };
    const commands = [
        cmd('new', 'New agent'),
        cmd('fix', 'fix-auth', { group: 'Needs you' }),
        cmd('loops', 'Loops'),
        cmd('card:1', 'old agent', { group: 'Past agents', minQuery: 2 }),
    ];
    it('empty query: recent first, then needs you, then the rest; past agents hidden', () => {
        const s = buildSections({ ...base, commands, query: '', recentIds: ['loops'] });
        expect(s.map((x) => x.title)).toEqual(['Recent', 'Needs you', 'Actions']);
        expect(s[0].commands.map((c) => c.id)).toEqual(['loops']);
        expect(s[2].commands.map((c) => c.id)).toEqual(['new']);
    });
    it('past agents appear from two characters', () => {
        expect(buildSections({ ...base, commands, query: 'o', recentIds: [] }).flatMap((x) => x.commands).map((c) => c.id)).not.toContain('card:1');
        expect(buildSections({ ...base, commands, query: 'ol', recentIds: [] }).flatMap((x) => x.commands).map((c) => c.id)).toContain('card:1');
    });
    it('caps recents at five', () => {
        const many = Array.from({ length: 8 }, (_, i) => cmd(`c${i}`, `Cmd ${i}`));
        const s = buildSections({ ...base, commands: many, query: '', recentIds: many.map((c) => c.id) });
        expect(s[0].commands).toHaveLength(5);
    });
});
