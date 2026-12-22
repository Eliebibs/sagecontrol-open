import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiMessage, ApiUpdateContainer } from './apiTypes';
import type { DecryptedMessage, Session } from './storageTypes';
import type { NormalizedMessage, RawRecord } from './typesRaw';
import type { InvalidateSync } from '@/utils/sync';
import type { Message } from './typesMessage';
import { createReducer, reducer } from './reducer/reducer';

type TranscriptFixture = {
    messages: Message[];
    messagesMap: Record<string, Message>;
    isLoaded?: boolean;
    hasMoreOlder?: boolean;
};

const mocks = vi.hoisted(() => ({
    request: vi.fn(),
    refreshMessages: vi.fn(),
    refreshVisibleGit: vi.fn(),
    refreshMutableGit: vi.fn(),
    focusSession: vi.fn(),
    decryptMessage: vi.fn(),
    decryptMessages: vi.fn(),
    applyMessages: vi.fn(),
    applyMessagesLoaded: vi.fn(),
    applyOlderMessagesPagination: vi.fn(),
    viewing: null as string | null,
    transcripts: {} as Record<string, TranscriptFixture>,
    sessions: {} as Record<string, Session>,
}));

vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'test-uuid' }));
vi.mock('expo-notifications', () => ({}));
vi.mock('react-native', () => ({
    Platform: { OS: 'web' },
    AppState: { currentState: 'active', addEventListener: vi.fn() },
}));
vi.mock('./apiSocket', () => ({ apiSocket: { request: mocks.request } }));
vi.mock('./encryption/encryption', () => ({ Encryption: class {} }));
vi.mock('./encryption/artifactEncryption', () => ({ ArtifactEncryption: class {} }));
vi.mock('@/encryption/blob', () => ({}));
vi.mock('./ops', () => ({}));
vi.mock('./pushRegistration', () => ({}));
vi.mock('./persistence', () => ({ loadPendingSettings: () => ({}) }));
vi.mock('@/utils/platform', () => ({ isRunningOnMac: () => false }));
vi.mock('@/utils/readFileBytes', () => ({}));
vi.mock('@/track', () => ({}));
vi.mock('./revenueCat', () => ({}));
vi.mock('./serverConfig', () => ({ getServerUrl: () => 'https://test.invalid' }));
vi.mock('@/config', () => ({ config: {} }));
vi.mock('@/modal', () => ({}));
vi.mock('@/text', () => ({ t: (key: string) => key }));
vi.mock('./apiArtifacts', () => ({}));
vi.mock('./apiFriends', () => ({}));
vi.mock('./apiFeed', () => ({ fetchFeed: vi.fn() }));
vi.mock('./apiAttachments', () => ({}));
vi.mock('./gitStatusSync', () => ({
    gitStatusSync: {
        getSync: () => ({ invalidate: mocks.refreshVisibleGit }),
        invalidate: mocks.refreshMutableGit,
    },
}));
vi.mock('@/realtime/hooks/voiceHooks', () => ({
    voiceHooks: { onSessionFocus: mocks.focusSession, onMessages: vi.fn() },
}));
vi.mock('./storage', () => ({
    storage: {
        getState: () => ({
            sessions: mocks.sessions,
            getActiveSessions: () => Object.values(mocks.sessions),
            applySessions: (sessions: Session[]) => {
                for (const session of sessions) mocks.sessions[session.id] = session;
            },
            isMutableToolCall: (_sessionId: string, toolId: string) => toolId === 'write-file',
            applyMessages: mocks.applyMessages,
            applyMessagesLoaded: mocks.applyMessagesLoaded,
            applyOlderMessagesPagination: mocks.applyOlderMessagesPagination,
            sessionMessages: mocks.transcripts,
            get currentViewingSessionId() { return mocks.viewing; },
        }),
    },
}));

interface SyncHarness {
    encryption: unknown;
    sessionLastSeq: Map<string, number>;
    sessionOldestSeq: Map<string, number>;
    pendingOutbox: Map<string, { localId: string; content: string }[]>;
    handleUpdate(update: unknown): Promise<void>;
    flushOutbox(sessionId: string): Promise<void>;
    fetchForwardSince(sessionId: string, encryption: unknown, fromSeq: number): Promise<void>;
    fetchInitialLatestPage(sessionId: string, encryption: unknown): Promise<void>;
    getMessagesSync(sessionId: string): InvalidateSync;
    onSessionVisible(sessionId: string): void;
    resyncOpenMessages(): void;
    messagesSync: Map<string, InvalidateSync>;
}

let sync: SyncHarness;

beforeAll(async () => {
    vi.stubGlobal('__DEV__', false);
    sync = (await import('./sync')).sync as unknown as SyncHarness;
});

function message(sequence: number): ApiMessage {
    return {
        id: `message-${sequence}`, seq: sequence, localId: null,
        content: { t: 'encrypted', c: 'test' }, createdAt: sequence, updatedAt: sequence,
    };
}

function update(sequence: number): ApiUpdateContainer {
    return {
        id: `update-${sequence}`, seq: sequence, createdAt: sequence,
        body: { t: 'new-message', sid: 's1', message: message(sequence) },
    };
}

function decrypted(sequence: number, event: { t: 'text'; text: string } | { t: 'tool-call-end'; call: string } = {
    t: 'text', text: `Reply ${sequence}`,
}): DecryptedMessage {
    const content: RawRecord = {
        role: 'session',
        content: { type: 'session', data: {
            id: `message-${sequence}`, time: sequence, role: 'agent', turn: 'turn-1', ev: event,
        } },
    };
    return { ...message(sequence), localId: null, content };
}

beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    sync.sessionLastSeq.clear();
    sync.sessionOldestSeq.clear();
    sync.pendingOutbox.clear();
    sync.messagesSync.clear();
    mocks.viewing = null;
    mocks.transcripts = { s1: { messages: [], messagesMap: {} } };
    mocks.sessions.s1 = {
        id: 's1', seq: 1, createdAt: 1, updatedAt: 1, active: true, activeAt: 1,
        metadata: null, metadataVersion: 1, agentState: null, agentStateVersion: 1,
        thinking: false, thinkingAt: 1, presence: 'online',
    };
    mocks.applyMessages.mockReturnValue({ changed: [], hasReadyEvent: false, enteredPlanMode: false, trimmed: false });
    mocks.decryptMessage.mockImplementation(async (incoming: ApiMessage) => decrypted(incoming.seq));
    mocks.decryptMessages.mockImplementation(async (incoming: ApiMessage[]) => incoming.map((item) => decrypted(item.seq)));
    sync.encryption = { getSessionEncryption: () => ({ decryptMessage: mocks.decryptMessage }) };
    vi.spyOn(sync, 'getMessagesSync').mockReturnValue({ invalidate: mocks.refreshMessages } as unknown as InvalidateSync);
});

afterEach(() => vi.restoreAllMocks());

describe('live message work budget', () => {
    it('renders 100 consecutive agent messages without redundant HTTP, git, or focus work', async () => {
        sync.sessionLastSeq.set('s1', 0);
        for (let sequence = 1; sequence <= 100; sequence++) await sync.handleUpdate(update(sequence));
        await Promise.resolve();
        expect(sync.sessionLastSeq.get('s1')).toBe(100);
        expect(mocks.applyMessages.mock.calls.flatMap((call) => call[1] as NormalizedMessage[])).toHaveLength(100);
        expect(mocks.refreshMessages).not.toHaveBeenCalled();
        expect(mocks.refreshVisibleGit).not.toHaveBeenCalled();
        expect(mocks.refreshMutableGit).not.toHaveBeenCalled();
        expect(mocks.focusSession).not.toHaveBeenCalled();
    });

    it('fetches gaps without advancing the receive cursor and ignores duplicate deliveries', async () => {
        sync.sessionLastSeq.set('s1', 10);
        await sync.handleUpdate(update(12));
        expect(mocks.refreshMessages).toHaveBeenCalledTimes(1);
        expect(sync.sessionLastSeq.get('s1')).toBe(10);
        await sync.handleUpdate(update(10));
        expect(mocks.refreshMessages).toHaveBeenCalledTimes(1);
        expect(mocks.applyMessages).not.toHaveBeenCalled();
    });

    it('fetches when a socket message cannot be decrypted', async () => {
        sync.sessionLastSeq.set('s1', 0);
        mocks.decryptMessage.mockResolvedValueOnce(null);
        await sync.handleUpdate(update(1));
        expect(mocks.refreshMessages).toHaveBeenCalledTimes(1);
    });

    it('does not fetch a transcript nobody has opened this run', async () => {
        mocks.decryptMessage.mockResolvedValueOnce(null);
        await sync.handleUpdate(update(1));
        expect(mocks.refreshMessages).not.toHaveBeenCalled();
    });

    it.each([1, 3])('refreshes git for file-changing results at seq %s, including gaps', async (sequence) => {
        sync.sessionLastSeq.set('s1', 0);
        mocks.decryptMessage.mockResolvedValueOnce(decrypted(sequence, { t: 'tool-call-end', call: 'write-file' }));
        await sync.handleUpdate(update(sequence));
        expect(mocks.refreshMutableGit).toHaveBeenCalledWith('s1');
        expect(mocks.refreshVisibleGit).not.toHaveBeenCalled();
    });

    it('still fetches transcript and git and notifies voice when the user opens a session', () => {
        sync.onSessionVisible('s1');
        expect(mocks.refreshMessages).toHaveBeenCalledTimes(1);
        expect(mocks.refreshVisibleGit).toHaveBeenCalledTimes(1);
        expect(mocks.focusSession).toHaveBeenCalledWith('s1', undefined);
    });
});

describe('write acknowledgements are not received transcript', () => {
    it('fetches a missed reply before an acknowledged send instead of skipping past it', async () => {
        sync.sessionLastSeq.set('s1', 10);
        sync.pendingOutbox.set('s1', [{ localId: 'outgoing', content: 'encrypted' }]);
        mocks.request.mockResolvedValueOnce({ ok: true, json: async () => ({ messages: [message(12)] }) });
        await sync.flushOutbox('s1');
        expect(sync.sessionLastSeq.get('s1')).toBe(10);
        expect(mocks.refreshMessages).toHaveBeenCalledTimes(1);
        expect(sync.pendingOutbox.has('s1')).toBe(false);

        mocks.request.mockResolvedValueOnce({ ok: true, json: async () => ({
            messages: [message(11), message(12)], hasMore: false,
        }) });
        await sync.fetchForwardSince('s1', { decryptMessages: mocks.decryptMessages }, sync.sessionLastSeq.get('s1')!);
        expect(mocks.request).toHaveBeenLastCalledWith('/v3/sessions/s1/messages?after_seq=10&limit=100');
        const received = mocks.applyMessages.mock.calls.flatMap((call) => call[1] as NormalizedMessage[]);
        expect(received.map((item) => item.id)).toEqual(['message-11', 'message-12']);
        expect(sync.sessionLastSeq.get('s1')).toBe(12);
    });

    it('does not manufacture an initial receive cursor from a send acknowledgement', async () => {
        sync.pendingOutbox.set('s1', [{ localId: 'outgoing', content: 'encrypted' }]);
        mocks.request.mockResolvedValueOnce({ ok: true, json: async () => ({ messages: [message(12)] }) });
        await sync.flushOutbox('s1');
        expect(sync.sessionLastSeq.has('s1')).toBe(false);
        expect(mocks.refreshMessages).toHaveBeenCalledTimes(1);
    });

    it('does no catch-up when the acknowledged send was already received via socket', async () => {
        sync.sessionLastSeq.set('s1', 12);
        sync.pendingOutbox.set('s1', [{ localId: 'outgoing', content: 'encrypted' }]);
        mocks.request.mockResolvedValueOnce({ ok: true, json: async () => ({ messages: [message(12)] }) });
        await sync.flushOutbox('s1');
        expect(sync.sessionLastSeq.get('s1')).toBe(12);
        expect(mocks.refreshMessages).not.toHaveBeenCalled();
    });
});

describe('HTTP catch-up racing live socket delivery', () => {
    it.each([{ page: [] }, { page: [message(11)] }])('keeps the live receive cursor when an older HTTP page returns: $page', async ({ page }) => {
        sync.sessionLastSeq.set('s1', 10);
        let finishRequest!: (response: unknown) => void;
        mocks.request.mockReturnValueOnce(new Promise((resolve) => { finishRequest = resolve; }));
        const catchUp = sync.fetchForwardSince('s1', { decryptMessages: mocks.decryptMessages }, 10);

        await sync.handleUpdate(update(11));
        await sync.handleUpdate(update(12));
        expect(sync.sessionLastSeq.get('s1')).toBe(12);
        finishRequest({ ok: true, json: async () => ({ messages: page, hasMore: false }) });
        await catchUp;

        expect(sync.sessionLastSeq.get('s1')).toBe(12);
        await sync.handleUpdate(update(13));
        expect(sync.sessionLastSeq.get('s1')).toBe(13);
        expect(mocks.refreshMessages).not.toHaveBeenCalled();
    });

    it('continues HTTP pagination at its own page boundary while preserving the newer socket cursor', async () => {
        sync.sessionLastSeq.set('s1', 10);
        let finishRequest!: (response: unknown) => void;
        mocks.request
            .mockReturnValueOnce(new Promise((resolve) => { finishRequest = resolve; }))
            .mockResolvedValueOnce({ ok: true, json: async () => ({ messages: [message(12)], hasMore: false }) });
        const catchUp = sync.fetchForwardSince('s1', { decryptMessages: mocks.decryptMessages }, 10);
        await sync.handleUpdate(update(11));
        await sync.handleUpdate(update(12));
        await sync.handleUpdate(update(13));
        finishRequest({ ok: true, json: async () => ({ messages: [message(11)], hasMore: true }) });
        await catchUp;

        expect(mocks.request).toHaveBeenNthCalledWith(2, '/v3/sessions/s1/messages?after_seq=11&limit=100');
        expect(sync.sessionLastSeq.get('s1')).toBe(13);
        expect(mocks.refreshMessages).not.toHaveBeenCalled();
    });
});

describe('initial history hydration', () => {
    beforeEach(() => {
        mocks.transcripts = {};
        const state = createReducer();
        mocks.applyMessages.mockImplementation((id: string, messages: NormalizedMessage[]) => {
            const result = reducer(state, messages);
            const transcript = mocks.transcripts[id] ??= { messages: [], messagesMap: {} };
            for (const message of result.messages) transcript.messagesMap[message.id] = message;
            transcript.messages = Object.values(transcript.messagesMap);
            return { changed: [], hasReadyEvent: false, enteredPlanMode: false, trimmed: false };
        });
        mocks.applyMessagesLoaded.mockImplementation((id: string) => {
            const transcript = mocks.transcripts[id] ??= { messages: [], messagesMap: {} };
            transcript.isLoaded = true;
        });
        mocks.applyOlderMessagesPagination.mockImplementation((id: string, info: { hasMore: boolean }) => {
            if (mocks.transcripts[id]) mocks.transcripts[id].hasMoreOlder = info.hasMore;
        });
    });

    const encryption = { decryptMessages: mocks.decryptMessages };
    const page = (messages: ApiMessage[], hasMore: boolean) => ({ ok: true, json: async () => ({ messages, hasMore }) });
    function hidden(sequence: number): DecryptedMessage {
        return {
            ...message(sequence), localId: null,
            content: { role: 'session', content: { type: 'session', data: {
                id: `message-${sequence}`, time: sequence, role: 'agent', turn: 'turn-1',
                ev: { t: 'service', text: '' }, usage: { input_tokens: 1, output_tokens: 1 },
            } } },
        };
    }

    it('continues past 100 invisible records then stops as soon as actual history renders', async () => {
        mocks.request
            .mockResolvedValueOnce(page(Array.from({ length: 100 }, (_, index) => message(200 - index)), true))
            .mockResolvedValueOnce(page([message(100)], true));
        mocks.decryptMessages.mockImplementation(async (messages: ApiMessage[]) => messages.map((item) => (
            item.seq > 100 ? hidden(item.seq) : decrypted(item.seq)
        )));
        await sync.fetchInitialLatestPage('s1', encryption);

        expect(mocks.request).toHaveBeenCalledTimes(2);
        expect(mocks.request).toHaveBeenLastCalledWith('/v3/sessions/s1/messages?before_seq=101&limit=100');
        expect(mocks.transcripts.s1.messages).toEqual([expect.objectContaining({ kind: 'agent-text', text: 'Reply 100' })]);
        expect(mocks.transcripts.s1).toMatchObject({ isLoaded: true, hasMoreOlder: true });
        expect(sync.sessionLastSeq.get('s1')).toBe(200);
        expect(sync.sessionOldestSeq.get('s1')).toBe(100);
    });

    it('loads only one page for an ordinary conversation and preserves the older-history flag', async () => {
        mocks.request.mockResolvedValueOnce(page([message(100)], true));
        await sync.fetchInitialLatestPage('s1', encryption);
        expect(mocks.request).toHaveBeenCalledTimes(1);
        expect(mocks.transcripts.s1).toMatchObject({ isLoaded: true, hasMoreOlder: true });
    });

    it('creates a genuinely empty transcript before storing its exhausted pagination state', async () => {
        mocks.request.mockResolvedValueOnce(page([message(1)], false));
        mocks.decryptMessages.mockResolvedValueOnce([{
            ...hidden(1), content: { role: 'session', content: { type: 'session', data: {
                id: 'hidden', time: 1, role: 'agent', turn: 'turn-1', ev: { t: 'turn-start' },
            } } },
        }]);
        await sync.fetchInitialLatestPage('s1', encryption);
        expect(mocks.transcripts.s1).toMatchObject({ messages: [], isLoaded: true, hasMoreOlder: false });
        expect(mocks.applyMessages).not.toHaveBeenCalled();
    });

    it('rejects a non-progressing server page rather than looping on invisible history', async () => {
        mocks.request.mockResolvedValue(page([message(100)], true));
        mocks.decryptMessages.mockResolvedValue([hidden(100)]);
        await expect(sync.fetchInitialLatestPage('s1', encryption)).rejects.toThrow('pagination stalled');
        expect(mocks.request).toHaveBeenCalledTimes(2);
        expect(sync.sessionLastSeq.has('s1')).toBe(false);
    });

    it('does not regress a newer receive cursor when the initial request completes', async () => {
        mocks.request.mockResolvedValueOnce(page([message(100)], false));
        mocks.decryptMessages.mockImplementationOnce(async () => {
            sync.sessionLastSeq.set('s1', 101);
            return [decrypted(100)];
        });
        await sync.fetchInitialLatestPage('s1', encryption);
        expect(sync.sessionLastSeq.get('s1')).toBe(101);
    });
});

describe('resync after foreground / reconnect', () => {
    it('refetches the chat on screen immediately, even with no messagesSync entry yet', () => {
        mocks.viewing = 's1';
        sync.resyncOpenMessages();
        expect(sync.getMessagesSync).toHaveBeenCalledWith('s1');
        expect(mocks.refreshMessages).toHaveBeenCalledTimes(1);
    });

    it('then nudges every other session opened this run, spread out, without creating entries', () => {
        vi.useFakeTimers();
        try {
            const other = vi.fn();
            sync.messagesSync.set('s2', { invalidate: other } as unknown as InvalidateSync);
            mocks.viewing = 's1';
            sync.resyncOpenMessages();
            expect(other).not.toHaveBeenCalled();
            vi.advanceTimersByTime(2000);
            expect(other).toHaveBeenCalledTimes(1);
            expect(sync.messagesSync.has('s1')).toBe(false);
        } finally {
            vi.useRealTimers();
        }
    });

    it('with nothing on screen only touches sessions already opened', () => {
        sync.resyncOpenMessages();
        expect(mocks.refreshMessages).not.toHaveBeenCalled();
    });
});
