import { DICTATION_RPC_METHOD, DictationService } from '@/daemon/dictation/dictationService';
import type { ProviderSwitchService } from '@/daemon/provider-switch/service';
/**
 * WebSocket client for machine/daemon communication with Happy server
 * Similar to ApiSessionClient but for machine-scoped connections
 */

import { io, Socket } from 'socket.io-client';
import { logger } from '@/ui/logger';
import { configuration } from '@/configuration';
import { MachineMetadata, DaemonState, Machine, Update, UpdateMachineBody } from './types';
import type {
    Loop,
    AgentProvider,
    AgentReviveResult,
    AgentArchiveResult,
    WikiListResult,
    WikiReadResult,
    WikiSearchResult,
    DocListResult,
    DocReadResult,
    DocWatchResult,
    DocWriteResult,
    BrowserOp,
    BrowserOpResult,
    BrowserBindResult,
    BrowserStreamTokenResult,
} from '@slopus/happy-wire';
import { BrowserOpSchema, BrowserBindParamsSchema } from '@slopus/happy-wire';
import { applyUpdate, checkForUpdate } from '@/daemon/selfUpdate';
import { registerCommonHandlers, SpawnSessionOptions, SpawnSessionResult } from '../modules/common/registerCommonHandlers';
import { encodeBase64, decodeBase64, encrypt, decrypt } from './encryption';
import { backoff } from '@/utils/time';
import { RpcHandlerManager } from './rpc/RpcHandlerManager';
import { createStateWriter } from './stateWriter';
import { registerBrowserLoginHandlers } from './registerBrowserLoginHandlers';
import { detectCLIAvailability, CLIAvailability } from '@/utils/detectCLI';
import { detectResumeSupport, type ResumeSupport } from '@/resume/localHappyAgentAuth';
import { shouldReconnect } from '@/utils/lidState';
import { getProjectPath } from '@/claude/utils/path';
import {
    forkSession as claudeForkSession,
    forkAndTruncateSession as claudeForkAndTruncateSession,
    listClaudeRewindPoints,
    ForkTruncateUuidNotFoundError,
    ForkSourceMissingError,
} from '@/claude/utils/claudeSessionFork';
import { CodexAppServerClient } from '@/codex/codexAppServerClient';
import {
    CodexForkRewindPointNotFoundError,
    forkCodexThread,
    listCodexRewindPoints,
} from '@/codex/codexThreadFork';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ServerToDaemonEvents {
    update: (data: Update) => void;
    'rpc-request': (data: { method: string, params: string }, callback: (response: string) => void) => void;
    'rpc-registered': (data: { method: string }) => void;
    'rpc-unregistered': (data: { method: string }) => void;
    'rpc-error': (data: { type: string, error: string }) => void;
    auth: (data: { success: boolean, user: string }) => void;
    error: (data: { message: string }) => void;
}

interface DaemonToServerEvents {
    'machine-alive': (data: {
        machineId: string;
        time: number;
    }) => void;

    'machine-update-metadata': (data: {
        machineId: string;
        metadata: string; // Encrypted MachineMetadata
        expectedVersion: number
    }, cb: (answer: {
        result: 'error'
    } | {
        result: 'version-mismatch'
        version: number,
        metadata: string
    } | {
        result: 'success',
        version: number,
        metadata: string
    }) => void) => void;

    'machine-update-state': (data: {
        machineId: string;
        daemonState: string; // Encrypted DaemonState
        expectedVersion: number
    }, cb: (answer: {
        result: 'error'
    } | {
        result: 'version-mismatch'
        version: number,
        daemonState: string
    } | {
        result: 'success',
        version: number,
        daemonState: string
    }) => void) => void;

    'rpc-register': (data: { method: string }) => void;
    'rpc-unregister': (data: { method: string }) => void;
    'rpc-call': (data: { method: string, params: any }, callback: (response: {
        ok: boolean
        result?: any
        error?: string
    }) => void) => void;
}

export type LoopControlResult = { ok: boolean; loop?: Loop; error?: string };

type MachineRpcHandlers = {
    providerSwitch?: ProviderSwitchService;
    spawnSession: (options: SpawnSessionOptions) => Promise<SpawnSessionResult>;
    resumeSession?: (sessionId: string, options?: { model?: string; permissionMode?: string }) => Promise<SpawnSessionResult>;
    stopSession: (sessionId: string) => boolean;
    requestShutdown: () => void;
    loopControl?: {
        pause: (loopId: string) => LoopControlResult;
        resume: (loopId: string) => LoopControlResult;
        cancel: (loopId: string) => LoopControlResult;
    };
    agentControl?: {
        revive: (params: { cardId: string; provider?: AgentProvider; projectPathOverride?: string; fresh?: boolean }) => Promise<AgentReviveResult>;
        archive: (cardId: string) => AgentArchiveResult;
        setImmortal: (cardId: string, enabled: boolean) => Promise<{ ok: boolean; error?: string }>;
        setBackground: (cardId: string, enabled: boolean, home?: { tabId?: string | null; tabName?: string | null }) => { ok: boolean; error?: string };
        setWorkspace: (target: { cardId?: string; sessionId?: string }, workspace: { path: string; name: string } | null) => Promise<{ ok: boolean; error?: string }>;
    };
    wikiControl?: {
        list: (sessionId: string) => WikiListResult;
        read: (sessionId: string, path: string) => WikiReadResult;
        search: (sessionId: string, query: string) => WikiSearchResult;
    };
    docControl?: {
        list: (sessionId: string) => DocListResult;
        read: (sessionId: string, docId: string) => DocReadResult;
        watch: (sessionId: string, docId: string, revision?: string) => Promise<DocWatchResult>;
        write: (sessionId: string, params: { docId?: string; title?: string; content: string }) => DocWriteResult;
    };
    browserControl?: {
        bind: (bindings: { sessionId: string; tabId: string }[]) => BrowserBindResult;
        op: (tabId: string, operation: BrowserOp) => Promise<BrowserOpResult>;
        streamToken: (tabId: string) => Promise<BrowserStreamTokenResult>;
    };
}

function requireNonEmptyString(value: unknown, name: string): string {
    if (typeof value !== 'string' || value.length === 0) {
        throw new Error(`${name} is required`);
    }
    return value;
}

async function withCodexAppServerClient<T>(handler: (client: CodexAppServerClient) => Promise<T>): Promise<T> {
    const client = new CodexAppServerClient();
    await client.connect();
    try {
        return await handler(client);
    } finally {
        await client.disconnect();
    }
}

const DAEMON_STATE_LIMIT_BYTES = 1_000_000;
const DAEMON_STATE_WARN_BYTES = DAEMON_STATE_LIMIT_BYTES / 2;
const STATE_MIN_GAP_MS = 1000;
const STATE_RETRY_MS = 5000;
const STATE_ACK_TIMEOUT_MS = 20_000;

export class ApiMachineClient {
    private socket!: Socket<ServerToDaemonEvents, DaemonToServerEvents>;
    private keepAliveInterval: NodeJS.Timeout | null = null;
    private lastKnownCLIAvailability: CLIAvailability | null = null;
    private lastKnownResumeSupport: ResumeSupport | null = null;
    private rpcHandlerManager: RpcHandlerManager;
    private resumeSessionHandler: ((sessionId: string, options?: { model?: string; permissionMode?: string }) => Promise<SpawnSessionResult>) | null = null;
    private reconnectInterval: NodeJS.Timeout | null = null;
    private daemonStateSource: () => Partial<DaemonState> = () => ({});
    private readonly stateWriter = createStateWriter({
        connected: () => this.socket?.connected === true,
        snapshot: () => JSON.stringify({ ...this.machine.daemonState, ...this.daemonStateSource() }),
        send: async (snapshot, expectedVersion) => {
            const daemonState = encodeBase64(encrypt(this.machine.encryptionKey, this.machine.encryptionVariant, JSON.parse(snapshot)));
            if (daemonState.length > DAEMON_STATE_WARN_BYTES) {
                logger.debug(`[API MACHINE] daemonState is ${daemonState.length} bytes; the relay drops the socket past ${DAEMON_STATE_LIMIT_BYTES}`);
            }
            const answer = await this.socket.timeout(STATE_ACK_TIMEOUT_MS).emitWithAck('machine-update-state', {
                machineId: this.machine.id,
                daemonState,
                expectedVersion,
            });
            return { result: answer.result === 'success' ? 'success' as const : 'version-mismatch' as const, version: answer.version };
        },
        version: () => this.machine.daemonStateVersion,
        accepted: (version) => { this.machine.daemonStateVersion = version; },
        minGapMs: STATE_MIN_GAP_MS,
        retryMs: STATE_RETRY_MS,
    });

    constructor(
        private token: string,
        private machine: Machine
    ) {
        // Initialize RPC handler manager
        this.rpcHandlerManager = new RpcHandlerManager({
            scopePrefix: this.machine.id,
            encryptionKey: this.machine.encryptionKey,
            encryptionVariant: this.machine.encryptionVariant,
            logger: (msg, data) => logger.debug(msg, data)
        });

        // null = unrestricted: the daemon serves the whole machine, and its
        // process.cwd() is an accident of where it was started, not a workspace.
        registerCommonHandlers(this.rpcHandlerManager, null);
    }

    setRPCHandlers({
        spawnSession,
        resumeSession,
        stopSession,
        requestShutdown,
        providerSwitch,
        loopControl,
        agentControl,
        wikiControl,
        docControl,
        browserControl
    }: MachineRpcHandlers) {
        this.resumeSessionHandler = resumeSession ?? null;
        if (providerSwitch) {
            this.rpcHandlerManager.registerHandler('provider-switch', async (params: unknown) => {
                const value = params as { sessionId?: unknown; provider?: unknown } | null;
                if (!value || typeof value.sessionId !== 'string' || !value.sessionId
                    || (value.provider !== 'claude' && value.provider !== 'codex')) {
                    return { ok: false, error: 'sessionId and provider (claude or codex) are required' };
                }
                return providerSwitch.start(value.sessionId, value.provider);
            });
            this.rpcHandlerManager.registerHandler('provider-switch-status', async (params: unknown) => {
                const value = params as { sessionId?: unknown } | null;
                if (!value || typeof value.sessionId !== 'string') return { ok: false, error: 'sessionId is required' };
                return providerSwitch.status(value.sessionId);
            });
        }

        if (loopControl) {
            const wrap = (fn: (loopId: string) => LoopControlResult) => (params: any): LoopControlResult => {
                const loopId = params?.loopId;
                if (typeof loopId !== 'string' || loopId.length === 0) {
                    return { ok: false, error: 'loopId is required' };
                }
                try {
                    return fn(loopId);
                } catch (error) {
                    return { ok: false, error: error instanceof Error ? error.message : String(error) };
                }
            };
            this.rpcHandlerManager.registerHandler('loop-pause', wrap(loopControl.pause));
            this.rpcHandlerManager.registerHandler('loop-resume', wrap(loopControl.resume));
            this.rpcHandlerManager.registerHandler('loop-cancel', wrap(loopControl.cancel));
        }

        if (agentControl) {
            this.rpcHandlerManager.registerHandler('agent-revive', async (params: any): Promise<AgentReviveResult> => {
                const cardId = params?.cardId;
                if (typeof cardId !== 'string' || cardId.length === 0) {
                    return { ok: false, error: 'cardId is required' };
                }
                const provider = params?.provider;
                if (provider !== undefined && provider !== 'claude' && provider !== 'codex') {
                    return { ok: false, error: `provider must be 'claude' or 'codex'` };
                }
                const projectPathOverride = typeof params?.projectPathOverride === 'string' ? params.projectPathOverride : undefined;
                try {
                    return await agentControl.revive({ cardId, provider, projectPathOverride, fresh: params?.fresh === true });
                } catch (error) {
                    return { ok: false, error: error instanceof Error ? error.message : String(error) };
                }
            });
            this.rpcHandlerManager.registerHandler('agent-immortal-set', async (params: any): Promise<AgentArchiveResult> => {
                const cardId = params?.cardId;
                if (typeof cardId !== 'string' || cardId.length === 0) {
                    return { ok: false, error: 'cardId is required' };
                }
                if (typeof params?.enabled !== 'boolean') {
                    return { ok: false, error: 'enabled must be a boolean' };
                }
                try {
                    return await agentControl.setImmortal(cardId, params.enabled);
                } catch (error) {
                    return { ok: false, error: error instanceof Error ? error.message : String(error) };
                }
            });
            this.rpcHandlerManager.registerHandler('agent-background-set', (params: any): AgentArchiveResult => {
                const cardId = params?.cardId;
                if (typeof cardId !== 'string' || cardId.length === 0) {
                    return { ok: false, error: 'cardId is required' };
                }
                if (typeof params?.enabled !== 'boolean') {
                    return { ok: false, error: 'enabled must be a boolean' };
                }
                try {
                    return agentControl.setBackground(cardId, params.enabled, {
                        tabId: typeof params?.homeTabId === 'string' ? params.homeTabId : null,
                        tabName: typeof params?.homeTabName === 'string' ? params.homeTabName : null,
                    });
                } catch (error) {
                    return { ok: false, error: error instanceof Error ? error.message : String(error) };
                }
            });
            this.rpcHandlerManager.registerHandler('agent-workspace-set', async (params: any): Promise<AgentArchiveResult> => {
                const target = {
                    cardId: typeof params?.cardId === 'string' ? params.cardId : undefined,
                    sessionId: typeof params?.sessionId === 'string' ? params.sessionId : undefined,
                };
                if (!target.cardId && !target.sessionId) return { ok: false, error: 'cardId or sessionId is required' };
                const joining = typeof params?.path === 'string' && params.path.startsWith('/') && typeof params?.name === 'string' && params.name.trim();
                if (params?.path != null && !joining) return { ok: false, error: 'path must be absolute and name must be set' };
                try {
                    return await agentControl.setWorkspace(target, joining ? { path: params.path, name: params.name.trim() } : null);
                } catch (error) {
                    return { ok: false, error: error instanceof Error ? error.message : String(error) };
                }
            });
            this.rpcHandlerManager.registerHandler('agent-archive', (params: any): AgentArchiveResult => {
                const cardId = params?.cardId;
                if (typeof cardId !== 'string' || cardId.length === 0) {
                    return { ok: false, error: 'cardId is required' };
                }
                try {
                    return agentControl.archive(cardId);
                } catch (error) {
                    return { ok: false, error: error instanceof Error ? error.message : String(error) };
                }
            });
        }

        if (wikiControl) {
            const requireSession = (params: any): string | null => {
                const sessionId = params?.sessionId;
                return typeof sessionId === 'string' && sessionId.length > 0 ? sessionId : null;
            };
            const guard = <T extends { ok: boolean; error?: string }>(fn: () => T): T => {
                try {
                    return fn();
                } catch (error) {
                    return { ok: false, error: error instanceof Error ? error.message : String(error) } as T;
                }
            };
            const listHandler = (params: any): WikiListResult => {
                const sessionId = requireSession(params);
                if (!sessionId) return { ok: false, error: 'sessionId is required' };
                return guard(() => wikiControl.list(sessionId));
            };
            const readHandler = (params: any): WikiReadResult => {
                const sessionId = requireSession(params);
                if (!sessionId) return { ok: false, error: 'sessionId is required' };
                const path = params?.path;
                if (typeof path !== 'string' || path.length === 0) return { ok: false, error: 'path is required' };
                return guard(() => wikiControl.read(sessionId, path));
            };
            const searchHandler = (params: any): WikiSearchResult => {
                const sessionId = requireSession(params);
                if (!sessionId) return { ok: false, error: 'sessionId is required' };
                const query = params?.query;
                if (typeof query !== 'string') return { ok: false, error: 'query is required' };
                return guard(() => wikiControl.search(sessionId, query));
            };
            this.rpcHandlerManager.registerHandler('wikiList', listHandler);
            this.rpcHandlerManager.registerHandler('wiki-list', listHandler);
            this.rpcHandlerManager.registerHandler('wikiRead', readHandler);
            this.rpcHandlerManager.registerHandler('wiki-read', readHandler);
            this.rpcHandlerManager.registerHandler('wikiSearch', searchHandler);
            this.rpcHandlerManager.registerHandler('wiki-search', searchHandler);
        }

        if (docControl) {
            const requireSession = (params: any): string | null => {
                const sessionId = params?.sessionId;
                return typeof sessionId === 'string' && sessionId.length > 0 ? sessionId : null;
            };
            const guard = <T extends { ok: boolean; error?: string }>(fn: () => T): T => {
                try {
                    return fn();
                } catch (error) {
                    return { ok: false, error: error instanceof Error ? error.message : String(error) } as T;
                }
            };
            const docListHandler = (params: any): DocListResult => {
                const sessionId = requireSession(params);
                if (!sessionId) return { ok: false, error: 'sessionId is required' };
                return guard(() => docControl.list(sessionId));
            };
            const docReadHandler = (params: any): DocReadResult => {
                const sessionId = requireSession(params);
                if (!sessionId) return { ok: false, error: 'sessionId is required' };
                const docId = params?.docId;
                if (typeof docId !== 'string' || docId.length === 0) return { ok: false, error: 'docId is required' };
                return guard(() => docControl.read(sessionId, docId));
            };
            const docWatchHandler = async (params: any): Promise<DocWatchResult> => {
                const sessionId = requireSession(params);
                if (!sessionId) return { ok: false, error: 'sessionId is required' };
                const docId = params?.docId;
                if (typeof docId !== 'string' || docId.length === 0) return { ok: false, error: 'docId is required' };
                const revision = typeof params?.revision === 'string' ? params.revision : undefined;
                try {
                    return await docControl.watch(sessionId, docId, revision);
                } catch (error) {
                    return { ok: false, error: error instanceof Error ? error.message : String(error) };
                }
            };
            const docWriteHandler = (params: any): DocWriteResult => {
                const sessionId = requireSession(params);
                if (!sessionId) return { ok: false, error: 'sessionId is required' };
                const content = params?.content;
                if (typeof content !== 'string') return { ok: false, error: 'content is required' };
                const docId = typeof params?.docId === 'string' ? params.docId : undefined;
                const title = typeof params?.title === 'string' ? params.title : undefined;
                return guard(() => docControl.write(sessionId, { docId, title, content }));
            };
            this.rpcHandlerManager.registerHandler('docList', docListHandler);
            this.rpcHandlerManager.registerHandler('doc-list', docListHandler);
            this.rpcHandlerManager.registerHandler('docRead', docReadHandler);
            this.rpcHandlerManager.registerHandler('doc-read', docReadHandler);
            this.rpcHandlerManager.registerHandler('docWatch', docWatchHandler);
            this.rpcHandlerManager.registerHandler('doc-watch', docWatchHandler);
            this.rpcHandlerManager.registerHandler('docWrite', docWriteHandler);
            this.rpcHandlerManager.registerHandler('doc-write', docWriteHandler);
        }

        this.rpcHandlerManager.registerHandler('machine-update-check', async () => {
            return await checkForUpdate();
        });
        this.rpcHandlerManager.registerHandler('machine-update-apply', async () => {
            const result = await applyUpdate();
            if (result.ok && result.restarting && requestShutdown) {
                setTimeout(() => {
                    logger.debug('[API MACHINE] Restarting daemon after self-update');
                    requestShutdown();
                }, 250);
            }
            return result;
        });

        if (browserControl) {
            registerBrowserLoginHandlers(this.rpcHandlerManager);
            this.rpcHandlerManager.registerHandler('browser-bind', (params: any): BrowserBindResult => {
                const parsed = BrowserBindParamsSchema.safeParse(params);
                if (!parsed.success) {
                    return { ok: false, error: 'bindings must be [{ sessionId, tabId }]' };
                }
                try {
                    return browserControl.bind(parsed.data.bindings);
                } catch (error) {
                    return { ok: false, error: error instanceof Error ? error.message : String(error) };
                }
            });
            this.rpcHandlerManager.registerHandler('browser-op', async (params: any): Promise<BrowserOpResult> => {
                const tabId = params?.tabId;
                if (typeof tabId !== 'string' || tabId.length === 0) {
                    return { ok: false, error: 'tabId is required' };
                }
                const operation = BrowserOpSchema.safeParse(params?.operation);
                if (!operation.success) {
                    return { ok: false, error: 'invalid operation' };
                }
                try {
                    return await browserControl.op(tabId, operation.data);
                } catch (error) {
                    return { ok: false, error: error instanceof Error ? error.message : String(error) };
                }
            });
            this.rpcHandlerManager.registerHandler('browser-stream-token', async (params: any): Promise<BrowserStreamTokenResult> => {
                const tabId = params?.tabId;
                if (typeof tabId !== 'string' || tabId.length === 0) {
                    return { ok: false, error: 'tabId is required' };
                }
                try {
                    return await browserControl.streamToken(tabId);
                } catch (error) {
                    return { ok: false, error: error instanceof Error ? error.message : String(error) };
                }
            });
        }

        const dictation = new DictationService();
        this.rpcHandlerManager.registerHandler(DICTATION_RPC_METHOD, (params: unknown) => dictation.handle(params));

        // Register spawn session handler
        this.rpcHandlerManager.registerHandler('spawn-happy-session', async (params: any) => {
            const { directory, sessionId, machineId, approvedNewDirectoryCreation, agent, permissionMode, modelMode, effortLevel, environmentVariables, token, resumeClaudeSessionId, resumeCodexThreadId, parentSessionId, forkedFromMessageId, isSideChat } = params || {};
            logger.debug(`[API MACHINE] Spawning session with params: ${JSON.stringify(params)}`);

            if (!directory) {
                throw new Error('Directory is required');
            }

            const result = await spawnSession({ directory, sessionId, machineId: this.machine.id, approvedNewDirectoryCreation, agent, permissionMode, modelMode, effortLevel, environmentVariables, token, resumeClaudeSessionId, resumeCodexThreadId, parentSessionId, forkedFromMessageId, isSideChat });

            switch (result.type) {
                case 'success':
                    logger.debug(`[API MACHINE] Spawned session ${result.sessionId}`);
                    return { type: 'success', sessionId: result.sessionId };

                case 'requestToApproveDirectoryCreation':
                    logger.debug(`[API MACHINE] Requesting directory creation approval for: ${result.directory}`);
                    return { type: 'requestToApproveDirectoryCreation', directory: result.directory };

                case 'error':
                    throw new Error(result.errorMessage);
            }
        });

        this.syncResumeSessionRpcRegistration();

        // Register stop session handler
        this.rpcHandlerManager.registerHandler('stop-session', (params: any) => {
            const { sessionId } = params || {};

            if (!sessionId) {
                throw new Error('Session ID is required');
            }

            const success = stopSession(sessionId);
            if (!success) {
                throw new Error('Session not found or failed to stop');
            }

            logger.debug(`[API MACHINE] Stopped session ${sessionId}`);
            return { message: 'Session stopped' };
        });

        // Register Claude session fork handlers (used by app-side fork /
        // duplicate flows). These take the source session's working
        // directory and underlying Claude UUID, copy the on-disk JSONL
        // — optionally truncated at a chosen message — and return the new
        // Claude UUID. The caller then spawns a fresh Happy session with
        // `resumeClaudeSessionId` set so `claude --resume <newUuid>`
        // continues the conversation.
        this.rpcHandlerManager.registerHandler('claude-fork-session', async (params: any) => {
            const { directory, claudeSessionId } = params || {};
            if (typeof directory !== 'string' || directory.length === 0) {
                throw new Error('directory is required');
            }
            if (typeof claudeSessionId !== 'string' || !UUID_RE.test(claudeSessionId)) {
                throw new Error('claudeSessionId must be a valid UUID');
            }
            try {
                const newClaudeSessionId = await claudeForkSession(getProjectPath(directory), claudeSessionId);
                return { type: 'success', newClaudeSessionId };
            } catch (error) {
                if (error instanceof ForkSourceMissingError) {
                    throw new Error('Claude session file not found on this machine');
                }
                throw error;
            }
        });

        // List user-text rewind points directly from the on-disk JSONL.
        // The server-side session log misses claudeUuid for messages typed
        // live in the app (legacy `sentFrom: 'web'` path); disk is the
        // source of truth and carries the right uuids for every message.
        this.rpcHandlerManager.registerHandler('claude-list-rewind-points', async (params: any) => {
            const { directory, claudeSessionId } = params || {};
            if (typeof directory !== 'string' || directory.length === 0) {
                throw new Error('directory is required');
            }
            if (typeof claudeSessionId !== 'string' || !UUID_RE.test(claudeSessionId)) {
                throw new Error('claudeSessionId must be a valid UUID');
            }
            try {
                const points = await listClaudeRewindPoints(getProjectPath(directory), claudeSessionId);
                return { type: 'success', points };
            } catch (error) {
                if (error instanceof ForkSourceMissingError) {
                    throw new Error('Claude session file not found on this machine');
                }
                throw error;
            }
        });

        this.rpcHandlerManager.registerHandler('claude-duplicate-session', async (params: any) => {
            const { directory, claudeSessionId, cutAfterUuid } = params || {};
            if (typeof directory !== 'string' || directory.length === 0) {
                throw new Error('directory is required');
            }
            if (typeof claudeSessionId !== 'string' || !UUID_RE.test(claudeSessionId)) {
                throw new Error('claudeSessionId must be a valid UUID');
            }
            if (typeof cutAfterUuid !== 'string' || !UUID_RE.test(cutAfterUuid)) {
                throw new Error('cutAfterUuid must be a valid UUID');
            }
            try {
                const newClaudeSessionId = await claudeForkAndTruncateSession(
                    getProjectPath(directory),
                    claudeSessionId,
                    cutAfterUuid,
                );
                return { type: 'success', newClaudeSessionId };
            } catch (error) {
                if (error instanceof ForkSourceMissingError) {
                    throw new Error('Claude session file not found on this machine');
                }
                if (error instanceof ForkTruncateUuidNotFoundError) {
                    throw new Error(
                        'The chosen rewind point is no longer present in the source session — try forking without truncation',
                    );
                }
                throw error;
            }
        });

        this.rpcHandlerManager.registerHandler('codex-fork-thread', async (params: any) => {
            const directory = requireNonEmptyString(params?.directory, 'directory');
            const codexThreadId = requireNonEmptyString(params?.codexThreadId, 'codexThreadId');

            const result = await withCodexAppServerClient((client) => forkCodexThread(client, {
                threadId: codexThreadId,
                cwd: directory,
            }));
            return result;
        });

        this.rpcHandlerManager.registerHandler('codex-list-rewind-points', async (params: any) => {
            const codexThreadId = requireNonEmptyString(params?.codexThreadId, 'codexThreadId');

            return withCodexAppServerClient(async (client) => {
                const { thread } = await client.readThread({
                    threadId: codexThreadId,
                    includeTurns: true,
                });
                return {
                    type: 'success',
                    points: listCodexRewindPoints(thread),
                };
            });
        });

        this.rpcHandlerManager.registerHandler('codex-duplicate-thread', async (params: any) => {
            const directory = requireNonEmptyString(params?.directory, 'directory');
            const codexThreadId = requireNonEmptyString(params?.codexThreadId, 'codexThreadId');
            const cutAfterItemId = requireNonEmptyString(params?.cutAfterItemId, 'cutAfterItemId');

            try {
                return await withCodexAppServerClient((client) => forkCodexThread(client, {
                    threadId: codexThreadId,
                    cwd: directory,
                    cutAfterItemId,
                }));
            } catch (error) {
                if (error instanceof CodexForkRewindPointNotFoundError) {
                    throw new Error(
                        'The chosen rewind point is no longer present in the source Codex thread — try forking without truncation',
                    );
                }
                throw error;
            }
        });

        // Register stop daemon handler
        this.rpcHandlerManager.registerHandler('stop-daemon', () => {
            logger.debug('[API MACHINE] Received stop-daemon RPC request');

            // Trigger shutdown callback after a delay
            setTimeout(() => {
                logger.debug('[API MACHINE] Initiating daemon shutdown from RPC');
                requestShutdown();
            }, 100);

            return { message: 'Daemon stop request acknowledged, starting shutdown sequence...' };
        });
    }

    private syncResumeSessionRpcRegistration(): void {
        const method = 'resume-happy-session';

        if (this.resumeSessionHandler) {
            if (!this.rpcHandlerManager.hasHandler(method)) {
                this.rpcHandlerManager.registerHandler(method, async (params: any) => {
                    const { sessionId, model, permissionMode } = params || {};

                    if (!sessionId || typeof sessionId !== 'string') {
                        throw new Error('Session ID is required');
                    }

                    const handler = this.resumeSessionHandler;
                    if (!handler) {
                        throw new Error('Resume session handler not available');
                    }

                    const result = await handler(sessionId, { model, permissionMode });
                    switch (result.type) {
                        case 'success':
                            return { type: 'success', sessionId: result.sessionId };
                        case 'requestToApproveDirectoryCreation':
                            return result;
                        case 'error':
                            throw new Error(result.errorMessage);
                    }
                });
            }
            return;
        }

        if (this.rpcHandlerManager.hasHandler(method)) {
            this.rpcHandlerManager.unregisterHandler(method);
        }
    }

    /**
     * Update machine metadata
     * Currently unused, changes from the mobile client are more likely
     * for example to set a custom name.
     */
    async updateMachineMetadata(handler: (metadata: MachineMetadata | null) => MachineMetadata): Promise<void> {
        await backoff(async () => {
            const updated = handler(this.machine.metadata);

            const answer = await this.socket.emitWithAck('machine-update-metadata', {
                machineId: this.machine.id,
                metadata: encodeBase64(encrypt(this.machine.encryptionKey, this.machine.encryptionVariant, updated)),
                expectedVersion: this.machine.metadataVersion
            });

            if (answer.result === 'success') {
                this.machine.metadata = decrypt(this.machine.encryptionKey, this.machine.encryptionVariant, decodeBase64(answer.metadata));
                this.machine.metadataVersion = answer.version;
                logger.debug('[API MACHINE] Metadata updated successfully');
            } else if (answer.result === 'version-mismatch') {
                if (answer.version > this.machine.metadataVersion) {
                    this.machine.metadataVersion = answer.version;
                    this.machine.metadata = decrypt(this.machine.encryptionKey, this.machine.encryptionVariant, decodeBase64(answer.metadata));
                }
                throw new Error('Metadata version mismatch'); // Triggers retry
            }
        });
    }

    setDaemonStateSource(source: () => Partial<DaemonState>): void {
        this.daemonStateSource = source;
    }

    updateDaemonState(handler: (state: DaemonState | null) => DaemonState): Promise<void> {
        this.machine.daemonState = handler(this.machine.daemonState);
        return this.stateWriter.request();
    }

    connect() {
        const serverUrl = configuration.serverUrl.replace(/^http/, 'ws');
        logger.debug(`[API MACHINE] Connecting to ${serverUrl}`);

        this.socket = io(serverUrl, {
            transports: ['websocket'],
            auth: {
                token: this.token,
                clientType: 'machine-scoped' as const,
                machineId: this.machine.id,
                happyClient: `cli-daemon/${configuration.currentCliVersion}`
            },
            path: '/v1/updates',
            reconnection: false,
        });

        this.socket.on('connect', () => {
            logger.debug('[API MACHINE] Connected to server');

            if (this.reconnectInterval) {
                clearInterval(this.reconnectInterval);
                this.reconnectInterval = null;
            }

            this.updateDaemonState((state) => ({
                ...state,
                status: 'running',
                pid: process.pid,
                httpPort: this.machine.daemonState?.httpPort,
                startedAt: Date.now()
            }));

            this.rpcHandlerManager.onSocketConnect(this.socket);
            this.syncResumeSessionRpcRegistration();
            this.startKeepAlive();

        });

        this.socket.on('disconnect', (reason) => {
            logger.debug(`[API MACHINE] Disconnected from server — reason: ${reason}`);
            this.rpcHandlerManager.onSocketDisconnect();
            this.stopKeepAlive();
            this.startSmartReconnect();
        });

        // Single consolidated RPC handler
        this.socket.on('rpc-request', async (data: { method: string, params: string }, callback: (response: string) => void) => {
            logger.debugLargeJson(`[API MACHINE] Received RPC request:`, data);
            callback(await this.rpcHandlerManager.handleRequest(data));
        });

        // Handle update events from server
        this.socket.on('update', (data: Update) => {
            // Machine clients should only care about machine updates
            if (data.body.t === 'update-machine' && (data.body as UpdateMachineBody).machineId === this.machine.id) {
                // Handle machine metadata or daemon state updates from other clients (e.g., mobile app)
                const update = data.body as UpdateMachineBody;

                if (update.metadata) {
                    logger.debug('[API MACHINE] Received external metadata update');
                    this.machine.metadata = decrypt(this.machine.encryptionKey, this.machine.encryptionVariant, decodeBase64(update.metadata.value));
                    this.machine.metadataVersion = update.metadata.version;
                }

                if (update.daemonState) {
                    logger.debug('[API MACHINE] Received external daemon state update');
                    this.machine.daemonState = decrypt(this.machine.encryptionKey, this.machine.encryptionVariant, decodeBase64(update.daemonState.value));
                    this.machine.daemonStateVersion = update.daemonState.version;
                }
            } else {
                logger.debug(`[API MACHINE] Received unknown update type: ${(data.body as any).t}`);
            }
        });

        this.socket.on('connect_error', (error) => {
            logger.debug(`[API MACHINE] Connection error: ${error.message}`);
            this.startSmartReconnect();
        });

        this.socket.io.on('error', (error: any) => {
            logger.debug('[API MACHINE] Socket error:', error);
        });
    }

    private sendKeepAlive() {
        const payload = {
            machineId: this.machine.id,
            time: Date.now()
        };
        if (process.env.DEBUG) {
            logger.debugLargeJson(`[API MACHINE] Emitting machine-alive`, payload);
        }
        this.socket.emit('machine-alive', payload);

        // Re-detect CLI availability and push metadata update if changed
        const newAvailability = detectCLIAvailability();
        const prev = this.lastKnownCLIAvailability;
        const newResumeSupport = detectResumeSupport();
        const prevResume = this.lastKnownResumeSupport;
        const cliAvailabilityChanged = !prev || prev.claude !== newAvailability.claude || prev.codex !== newAvailability.codex || prev.gemini !== newAvailability.gemini || prev.openclaw !== newAvailability.openclaw;
        const resumeSupportChanged = !prevResume
            || prevResume.rpcAvailable !== newResumeSupport.rpcAvailable
            || prevResume.happyAgentAuthenticated !== newResumeSupport.happyAgentAuthenticated;

        if (cliAvailabilityChanged || resumeSupportChanged) {
            this.lastKnownCLIAvailability = newAvailability;
            this.lastKnownResumeSupport = newResumeSupport;
            this.updateMachineMetadata((metadata) => ({
                ...(metadata || {} as any),
                cliAvailability: newAvailability,
                resumeSupport: { ...newResumeSupport, rpcAvailable: !!this.resumeSessionHandler },
            })).catch((err) => {
                logger.debug('[API MACHINE] Failed to update machine capabilities:', err);
            });
        }
    }

    private startKeepAlive() {
        this.stopKeepAlive();
        this.sendKeepAlive();
        this.keepAliveInterval = setInterval(() => {
            this.sendKeepAlive();
        }, 20000);
        logger.debug('[API MACHINE] Keep-alive started (20s interval)');
    }

    private startSmartReconnect() {
        if (this.reconnectInterval) return;

        this.reconnectInterval = setInterval(() => {
            if (this.socket.connected) {
                clearInterval(this.reconnectInterval!);
                this.reconnectInterval = null;
                return;
            }
            if (!shouldReconnect()) {
                logger.debug('[API MACHINE] Still not ready to reconnect');
                return;
            }
            logger.debug('[API MACHINE] Attempting reconnect');
            this.socket.connect();
        }, 3000);

        if (shouldReconnect()) {
            logger.debug('[API MACHINE] Network up + lid open — reconnecting in 1s');
            setTimeout(() => { if (!this.socket.connected) this.socket.connect() }, 1000);
        }
    }

    private stopKeepAlive() {
        if (this.keepAliveInterval) {
            clearInterval(this.keepAliveInterval);
            this.keepAliveInterval = null;
            logger.debug('[API MACHINE] Keep-alive stopped');
        }
    }

    shutdown() {
        logger.debug('[API MACHINE] Shutting down');
        this.stopKeepAlive();
        if (this.reconnectInterval) {
            clearInterval(this.reconnectInterval);
            this.reconnectInterval = null;
        }
        if (this.socket) {
            this.socket.close();
            logger.debug('[API MACHINE] Socket closed');
        }
    }
}
