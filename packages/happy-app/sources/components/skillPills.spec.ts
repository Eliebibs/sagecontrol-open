import { describe, expect, it } from 'vitest';

import {
    FAVORITE_SKILLS,
    activeSkills,
    composeMessageWithSkills,
    consumeSessionSkills,
    isValidSkillKey,
} from './skillPills';

describe('skillPills — roster', () => {
    it('gives every skill a unique key, a label and an instruction', () => {
        expect(new Set(FAVORITE_SKILLS.map((s) => s.key)).size).toBe(FAVORITE_SKILLS.length);
        expect(FAVORITE_SKILLS.every((s) => s.label && s.instruction.startsWith(`${s.key}: `))).toBe(true);
    });

    it('validates known keys and rejects unknown ones', () => {
        expect(isValidSkillKey('sageLoop')).toBe(true);
        expect(isValidSkillKey('nope')).toBe(false);
    });
});

describe('composeMessageWithSkills — 0 pills on', () => {
    it('returns the message byte-for-byte unchanged when nothing is armed', () => {
        const msg = 'ship the fix and run CI';
        expect(composeMessageWithSkills(msg, [])).toBe(msg);
    });

    it('ignores unknown/stale keys and stays clean', () => {
        const msg = 'hello';
        expect(composeMessageWithSkills(msg, ['ghost', 'gone'])).toBe(msg);
    });

    it('leaves an empty message empty when nothing is armed', () => {
        expect(composeMessageWithSkills('', [])).toBe('');
    });
});

describe('composeMessageWithSkills — 1 pill on', () => {
    it('appends only the armed skill block, separated by a blank line', () => {
        const out = composeMessageWithSkills('watch the deploy', ['sageLoop']);
        expect(out).toContain('watch the deploy\n\n[Apply these skills to this task:');
        expect(out).toContain('loop_create');
        expect(out).not.toContain('`notify` MCP tool');
        expect(out.endsWith(']')).toBe(true);
    });

    it('works for the notify pill alone', () => {
        const out = composeMessageWithSkills('done for now', ['notify']);
        expect(out).toContain('`notify` MCP tool');
        expect(out).not.toContain('loop_create');
    });
});

describe('composeMessageWithSkills — 2 pills on', () => {
    it('appends both skills as bullets in canonical pill order', () => {
        const out = composeMessageWithSkills('go', ['notify', 'sageLoop']);
        const sageLoopAt = out.indexOf('sageLoop:');
        const notifyAt = out.indexOf('notify:');
        expect(sageLoopAt).toBeGreaterThan(-1);
        expect(notifyAt).toBeGreaterThan(-1);
        expect(sageLoopAt).toBeLessThan(notifyAt);
        expect((out.match(/\n- /g) ?? []).length).toBe(2);
        expect((out.match(/\[Apply these skills to this task:/g) ?? []).length).toBe(1);
    });

    it('stands the block alone (no leading blank line) when the message is empty', () => {
        const out = composeMessageWithSkills('', ['sageLoop', 'notify']);
        expect(out.startsWith('[Apply these skills to this task:')).toBe(true);
    });
});

describe('activeSkills', () => {
    it('returns the FavoriteSkill objects for armed keys, in canonical order', () => {
        expect(activeSkills(['mocks', 'notify', 'sageLoop']).map((s) => s.key)).toEqual(['sageLoop', 'notify', 'mocks']);
        expect(activeSkills([]).length).toBe(0);
    });
});

describe('consumeSessionSkills — one-shot semantics', () => {
    function fakeStore(initial: Record<string, string[]>) {
        let pills = initial;
        const applied: Record<string, string[]>[] = [];
        return {
            applied,
            current: () => pills,
            getState: () => ({
                localSettings: { sessionSkillPills: pills },
                applyLocalSettings: (s: { sessionSkillPills: Record<string, string[]> }) => {
                    pills = s.sessionSkillPills;
                    applied.push(s.sessionSkillPills);
                },
            }),
        };
    }

    it('returns armed keys and clears them (pills un-highlight after the send)', () => {
        const store = fakeStore({ s1: ['sageLoop', 'sageMD'], s2: ['notify'] });
        expect(consumeSessionSkills('s1', store)).toEqual(['sageLoop', 'sageMD']);
        expect(store.current()).toEqual({ s1: [], s2: ['notify'] });
    });

    it('a second send after consumption goes out clean', () => {
        const store = fakeStore({ s1: ['sageLoop'] });
        const first = consumeSessionSkills('s1', store);
        expect(composeMessageWithSkills('msg', first)).toContain('[Apply these skills');
        const second = consumeSessionSkills('s1', store);
        expect(second).toEqual([]);
        expect(composeMessageWithSkills('msg', second)).toBe('msg');
    });

    it('does not write settings at all when nothing is armed', () => {
        const store = fakeStore({});
        expect(consumeSessionSkills('s1', store)).toEqual([]);
        expect(store.applied.length).toBe(0);
    });
});
