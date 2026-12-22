import { describe, it, expect, vi } from 'vitest';

vi.mock('@/panes/commands', () => ({
    archiveAgent: () => undefined, cancelLoop: () => undefined, closePane: () => undefined,
    closeTab: () => undefined, describeWorkspace: () => undefined, findAgents: () => undefined,
    focusPane: () => undefined, listLoops: () => undefined, newAgent: () => undefined,
    listSkills: () => undefined, setSkill: () => undefined, stopAgent: () => undefined,
    pauseLoop: () => undefined, readChat: () => undefined, renameTab: () => undefined,
    resumeLoop: () => undefined, reviveAgent: () => undefined, sendToPane: () => undefined,
    splitPane: () => undefined, switchToTab: () => undefined,
    wikiList: () => undefined, wikiRead: () => undefined, wikiSearch: () => undefined,
}));
vi.mock('@/sync/sync', () => ({ sync: { sendMessage: vi.fn() } }));
vi.mock('@/sync/ops', () => ({ sessionAllow: vi.fn(), sessionDeny: vi.fn() }));
vi.mock('@/sync/storage', () => ({ storage: { getState: () => ({ sessions: {} }) } }));
vi.mock('@/track', () => ({ trackVoicePermissionResponse: vi.fn() }));
vi.mock('@/sync/persistence', () => ({ getVoiceMessageCount: () => 0, incrementVoiceMessageCount: vi.fn() }));
vi.mock('./RealtimeSession', () => ({ getVoiceSession: () => null, isVoiceSessionStarted: () => false }));
vi.mock('./think', () => ({ think: vi.fn() }));
vi.mock('./voiceLog', () => ({ voiceLog: { tool: vi.fn() } }));

import { OPENAI_REALTIME_TOOLS } from './openaiRealtimeTools';
import { realtimeClientTools } from './realtimeClientTools';

const declared = OPENAI_REALTIME_TOOLS.map((t) => t.name);
const LOCAL_ONLY = new Set(['skip_turn']);

describe('voice tool registration', () => {
    it('every declared tool has an implementation dispatch can find', () => {
        const missing = declared
            .filter((name) => !LOCAL_ONLY.has(name))
            .filter((name) => typeof (realtimeClientTools as Record<string, unknown>)[name] !== 'function');
        expect(missing).toEqual([]);
    });

    it('every implemented tool is declared, or the model never learns it exists', () => {
        const undeclared = Object.keys(realtimeClientTools).filter((name) => !declared.includes(name));
        expect(undeclared).toEqual([]);
    });

    it('declares the wiki read tools and think', () => {
        expect(declared).toEqual(expect.arrayContaining(['wikiSearch', 'wikiRead', 'wikiList', 'think']));
    });

    it('names no tool twice — dispatch resolves by name', () => {
        expect(new Set(declared).size).toBe(declared.length);
    });

    it('no new tool asks the model for a session id', () => {
        for (const name of ['wikiSearch', 'wikiRead', 'wikiList', 'think']) {
            const tool = OPENAI_REALTIME_TOOLS.find((t) => t.name === name)!;
            expect(Object.keys(tool.parameters.properties ?? {})).not.toContain('sessionId');
        }
    });

    it('marks the required parameters each verb cannot work without', () => {
        const required = (name: string) => OPENAI_REALTIME_TOOLS.find((t) => t.name === name)!.parameters.required;
        expect(required('wikiSearch')).toEqual(['query']);
        expect(required('wikiRead')).toEqual(['path']);
        expect(required('wikiList')).toEqual([]);
        expect(required('think')).toEqual(['question']);
    });

    it('tells the model that think cannot hear the conversation', () => {
        const think = OPENAI_REALTIME_TOOLS.find((t) => t.name === 'think')!;
        expect(think.description.toUpperCase()).toContain('CANNOT HEAR');
    });
});
