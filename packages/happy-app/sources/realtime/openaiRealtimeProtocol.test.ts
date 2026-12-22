import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = vi.hoisted(() => ({
    realtimeStatus: 'connecting' as string,
    calls: [] as any[],
}));

vi.mock('@/sync/storage', () => ({
    storage: {
        getState: () => ({
            realtimeStatus: mockState.realtimeStatus,
            setRealtimeStatus: (s: string) => { mockState.realtimeStatus = s; mockState.calls.push(['setRealtimeStatus', s]); },
            setRealtimeMode: (m: string, force?: boolean) => mockState.calls.push(['setRealtimeMode', m, force]),
            clearRealtimeModeDebounce: () => mockState.calls.push(['clearRealtimeModeDebounce']),
            incrementVoiceSessionGeneration: () => mockState.calls.push(['incrementVoiceSessionGeneration']),
        }),
    },
}));

const toolMock = vi.hoisted(() => ({ calls: [] as any[], result: 'TOOL_OK' as string }));

vi.mock('./openaiRealtimeTools', () => ({
    OPENAI_REALTIME_TOOLS: [{ type: 'function', name: 'describeWorkspace', parameters: {} }],
    SILENT_TOOLS: new Set(['skip_turn']),
    dispatchRealtimeTool: async (name: string, args: unknown) => {
        toolMock.calls.push([name, args]);
        return toolMock.result;
    },
}));

import {
    RealtimeProtocol,
    parseCallId,
    notifyConnected,
    notifySessionClosed,
} from './openaiRealtimeProtocol';
import { OPENAI_REALTIME_TOOLS } from './openaiRealtimeTools';
import { OPENAI_REALTIME_CONFIG } from './voiceConfig';

const flush = () => new Promise((r) => setTimeout(r, 0));

function makeProtocol(sendReturns = true) {
    const sent: any[] = [];
    const send = vi.fn((p: Record<string, unknown>) => { sent.push(p); return sendReturns; });
    const protocol = new RealtimeProtocol(send);
    return { protocol, send, sent };
}

beforeEach(() => {
    mockState.realtimeStatus = 'connecting';
    mockState.calls = [];
    toolMock.calls = [];
    toolMock.result = 'TOOL_OK';
});

describe('parseCallId', () => {
    it('extracts the id from a /v1/realtime/calls/{id} Location header', () => {
        expect(parseCallId('/v1/realtime/calls/rtc_abc123', 999)).toBe('rtc_abc123');
    });
    it('handles a full URL with trailing slash', () => {
        expect(parseCallId('https://api.openai.com/v1/realtime/calls/xyz/', 999)).toBe('xyz');
    });
    it('falls back to a synthetic id when the header is missing', () => {
        expect(parseCallId(null, 4242)).toBe('rt_4242');
        expect(parseCallId('', 7)).toBe('rt_7');
    });
});

describe('RealtimeProtocol outbound', () => {
    it('sendSessionUpdate carries instructions, voice, turn detection and tools', () => {
        const { protocol, sent } = makeProtocol();
        protocol.reset({ sessionId: 's', systemPrompt: 'SYS', firstMessage: 'Hi', voice: 'marin' });
        protocol.sendSessionUpdate();

        expect(sent).toHaveLength(1);
        const p = sent[0];
        expect(p.type).toBe('session.update');
        expect(p.session.instructions).toBe('SYS');
        expect(p.session.audio.output.voice).toBe('marin');
        expect(p.session.audio.input.turn_detection).toEqual(OPENAI_REALTIME_CONFIG.TURN_DETECTION);
        expect(p.session.tools).toBe(OPENAI_REALTIME_TOOLS);
        expect(p.session.tool_choice).toBe('auto');
    });

    it('sendSessionUpdate omits instructions/voice when not provided', () => {
        const { protocol, sent } = makeProtocol();
        protocol.reset({ sessionId: 's' });
        protocol.sendSessionUpdate();
        expect(sent[0].session.instructions).toBeUndefined();
        expect(sent[0].session.audio.output.voice).toBeUndefined();
    });

    it('sendGreeting fires exactly once and quotes the first message', () => {
        const { protocol, sent } = makeProtocol();
        protocol.reset({ sessionId: 's', firstMessage: 'Hello the user' });
        protocol.sendGreeting();
        protocol.sendGreeting();
        expect(sent).toHaveLength(1);
        expect(sent[0].type).toBe('response.create');
        expect(sent[0].response.instructions).toContain('Hello the user');
    });

    it('sendGreeting with no first message sends nothing but still latches', () => {
        const { protocol, sent } = makeProtocol();
        protocol.reset({ sessionId: 's' });
        protocol.sendGreeting();
        expect(sent).toHaveLength(0);
    });

    it('sendTextMessage sends a user item then response.create', () => {
        const { protocol, sent } = makeProtocol();
        protocol.reset({ sessionId: 's' });
        protocol.sendTextMessage('run the tests');
        expect(sent).toHaveLength(2);
        expect(sent[0].type).toBe('conversation.item.create');
        expect(sent[0].item.role).toBe('user');
        expect(sent[0].item.content[0]).toEqual({ type: 'input_text', text: 'run the tests' });
        expect(sent[1].type).toBe('response.create');
    });

    it('sendTextMessage skips response.create if the item could not be sent', () => {
        const { protocol, sent } = makeProtocol(false);
        protocol.reset({ sessionId: 's' });
        protocol.sendTextMessage('hi');
        expect(sent).toHaveLength(1);
    });

    it('sendContextualUpdate sends one silent user item with the no-respond prefix', () => {
        const { protocol, sent } = makeProtocol();
        protocol.reset({ sessionId: 's' });
        protocol.sendContextualUpdate('tab 2 pane 1 is blocked');
        expect(sent).toHaveLength(1);
        expect(sent[0].type).toBe('conversation.item.create');
        expect(sent[0].item.content[0].text).toContain('do not respond');
        expect(sent[0].item.content[0].text).toContain('tab 2 pane 1 is blocked');
    });
});

describe('RealtimeProtocol server events', () => {
    it('output_audio_buffer.started sets agent-speaking mode', () => {
        const { protocol } = makeProtocol();
        protocol.reset({ sessionId: 's' });
        protocol.handleServerEvent(JSON.stringify({ type: 'output_audio_buffer.started' }));
        expect(mockState.calls).toContainEqual(['setRealtimeMode', 'agent-speaking', undefined]);
    });

    it('user speech during agent audio triggers barge-in (output_audio_buffer.clear), not a mode set', () => {
        const { protocol, sent } = makeProtocol();
        protocol.reset({ sessionId: 's' });
        protocol.handleServerEvent(JSON.stringify({ type: 'output_audio_buffer.started' }));
        mockState.calls = [];
        protocol.handleServerEvent(JSON.stringify({ type: 'input_audio_buffer.speech_started' }));
        expect(sent).toContainEqual({ type: 'output_audio_buffer.clear' });
        expect(mockState.calls.find((c) => c[0] === 'setRealtimeMode')).toBeUndefined();
    });

    it('user speech while agent is idle flips to user-speaking (forced)', () => {
        const { protocol, sent } = makeProtocol();
        protocol.reset({ sessionId: 's' });
        protocol.handleServerEvent(JSON.stringify({ type: 'input_audio_buffer.speech_started' }));
        expect(sent.find((p) => p.type === 'output_audio_buffer.clear')).toBeUndefined();
        expect(mockState.calls).toContainEqual(['setRealtimeMode', 'user-speaking', true]);
    });

    it('agent audio stopped returns to idle when the user is not speaking', () => {
        const { protocol } = makeProtocol();
        protocol.reset({ sessionId: 's' });
        protocol.handleServerEvent(JSON.stringify({ type: 'output_audio_buffer.started' }));
        mockState.calls = [];
        protocol.handleServerEvent(JSON.stringify({ type: 'output_audio_buffer.stopped' }));
        expect(mockState.calls).toContainEqual(['setRealtimeMode', 'idle', undefined]);
    });

    it('a function call dispatches the tool and requests a spoken response', async () => {
        const { protocol, sent } = makeProtocol();
        protocol.reset({ sessionId: 's' });
        protocol.handleServerEvent(JSON.stringify({
            type: 'response.function_call_arguments.done',
            name: 'describeWorkspace',
            call_id: 'call_1',
            arguments: '{}',
        }));
        await flush();
        expect(toolMock.calls).toContainEqual(['describeWorkspace', {}]);
        const out = sent.find((p) => p.type === 'conversation.item.create' && p.item?.type === 'function_call_output');
        expect(out?.item.call_id).toBe('call_1');
        expect(out?.item.output).toBe('TOOL_OK');
        expect(sent.find((p) => p.type === 'response.create')).toBeTruthy();
    });

    it('a silent tool (skip_turn) returns output but requests NO response', async () => {
        const { protocol, sent } = makeProtocol();
        protocol.reset({ sessionId: 's' });
        protocol.handleServerEvent(JSON.stringify({
            type: 'response.function_call_arguments.done',
            name: 'skip_turn',
            call_id: 'call_2',
            arguments: '{}',
        }));
        await flush();
        expect(sent.find((p) => p.item?.type === 'function_call_output')).toBeTruthy();
        expect(sent.find((p) => p.type === 'response.create')).toBeUndefined();
    });

    it('malformed JSON is ignored (no throw, no sends, no storage writes)', () => {
        const { protocol, sent } = makeProtocol();
        protocol.reset({ sessionId: 's' });
        expect(() => protocol.handleServerEvent('not json {')).not.toThrow();
        expect(sent).toHaveLength(0);
        expect(mockState.calls).toHaveLength(0);
    });
});

describe('status transitions', () => {
    it('notifyConnected sets connected + idle', () => {
        notifyConnected();
        expect(mockState.calls).toContainEqual(['setRealtimeStatus', 'connected']);
        expect(mockState.calls).toContainEqual(['setRealtimeMode', 'idle', undefined]);
    });

    it('notifySessionClosed from a live session increments the generation', () => {
        mockState.realtimeStatus = 'connected';
        const wasLive = notifySessionClosed();
        expect(wasLive).toBe(true);
        expect(mockState.calls).toContainEqual(['setRealtimeStatus', 'disconnected']);
        expect(mockState.calls).toContainEqual(['incrementVoiceSessionGeneration']);
    });

    it('notifySessionClosed from an already-dead session does not bump the generation', () => {
        mockState.realtimeStatus = 'disconnected';
        const wasLive = notifySessionClosed();
        expect(wasLive).toBe(false);
        expect(mockState.calls.find((c) => c[0] === 'incrementVoiceSessionGeneration')).toBeUndefined();
    });
});
