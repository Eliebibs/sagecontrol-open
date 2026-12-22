import { z } from 'zod';
import { sync } from '@/sync/sync';
import { decidePermission } from '@/sync/decide';
import { storage } from '@/sync/storage';
import { trackVoicePermissionResponse } from '@/track';
import { getVoiceSession, isVoiceSessionStarted } from './RealtimeSession';
import {
    getVoiceMessageCount,
    incrementVoiceMessageCount,
} from '@/sync/persistence';
import {
    archiveAgent,
    cancelLoop,
    closePane,
    closeTab,
    describeWorkspace,
    findAgents,
    focusPane,
    listLoops,
    newAgent,
    listSkills,
    setSkill,
    stopAgent,
    pauseLoop,
    readChat,
    renameTab,
    resumeLoop,
    reviveAgent,
    sendToPane,
    splitPane,
    switchToTab,
    wikiList,
    wikiRead,
    wikiSearch,
} from '@/panes/commands';
import { think } from './think';

/**
 * Static client tools for the realtime voice interface.
 * These tools allow the voice assistant to interact with Claude Code sessions.
 */
export const realtimeClientTools = {
    /**
     * Send a message to a specific Claude Code session
     */
    sendMessageToSession: async (parameters: unknown) => {
        const schema = z.object({
            sessionId: z.string().min(1),
            message: z.string().min(1)
        });
        const parsed = schema.safeParse(parameters);

        if (!parsed.success) {
            console.error('❌ Invalid parameters:', parsed.error);
            return "error (invalid parameters)";
        }

        const { sessionId, message } = parsed.data;
        console.log('📤 Sending message to session:', sessionId);
        await sync.sendMessage(sessionId, message, { source: 'voice' });
        incrementVoiceMessageCount();
        const voiceMessageCount = getVoiceMessageCount();
        if (isVoiceSessionStarted()) {
            getVoiceSession()?.sendContextualUpdate([
                '# Runtime counters updated',
                `- voice_message_count: ${voiceMessageCount}`,
            ].join('\n'));
        }
        return "sent [DO NOT say anything else, simply say 'sent']";
    },

    /**
     * Respond to a permission request from a Claude Code session
     */
    processPermissionRequest: async (parameters: unknown) => {
        const schema = z.object({
            requestId: z.string().min(1),
            decision: z.enum(['allow', 'deny'])
        });
        const parsed = schema.safeParse(parameters);

        if (!parsed.success) {
            console.error('❌ Invalid parameters:', parsed.error);
            return "error (invalid parameters)";
        }

        const { requestId, decision } = parsed.data;

        // Find which session owns this request
        const sessions = storage.getState().sessions;
        let sessionId: string | null = null;
        for (const [id, session] of Object.entries(sessions)) {
            if (session?.agentState?.requests?.[requestId]) {
                sessionId = id;
                break;
            }
        }

        if (!sessionId) {
            console.error('❌ No session found with request:', requestId);
            return "error (permission request not found)";
        }

        console.log('🔍 processPermissionRequest:', decision, 'for session:', sessionId, 'request:', requestId);

        try {
            await decidePermission({ sessionId, requestId, decision });
            trackVoicePermissionResponse(decision === 'allow');
            return "done [DO NOT say anything else, simply say 'done']";
        } catch (error) {
            console.error('❌ Failed to process permission:', error);
            return `error (failed to ${decision} permission)`;
        }
    },

    describeWorkspace: async () => {
        return JSON.stringify(describeWorkspace());
    },

    readPaneChat: async (parameters: unknown) => {
        const parsed = z.object({
            tab: z.number().int().positive().optional(),
            pane: z.number().int().positive().optional(),
            limit: z.number().int().positive().optional(),
        }).safeParse(parameters ?? {});
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(readChat(parsed.data));
    },

    sendToPane: async (parameters: unknown) => {
        const parsed = z.object({
            message: z.string().min(1),
            tab: z.number().int().positive().optional(),
            pane: z.number().int().positive().optional(),
            withSkills: z.array(z.string()).optional(),
        }).safeParse(parameters);
        if (!parsed.success) return 'error (invalid parameters)';
        incrementVoiceMessageCount();
        return JSON.stringify(await sendToPane(parsed.data));
    },

    stopAgent: async (parameters: unknown) => {
        const parsed = z.object({ tab: z.number().int().positive().optional(), pane: z.number().int().positive().optional() }).safeParse(parameters ?? {});
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(await stopAgent(parsed.data));
    },
    listSkills: async (parameters: unknown) => {
        const parsed = z.object({ tab: z.number().int().positive().optional(), pane: z.number().int().positive().optional() }).safeParse(parameters ?? {});
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(listSkills(parsed.data));
    },
    setSkill: async (parameters: unknown) => {
        const parsed = z.object({ skill: z.string().min(1), on: z.boolean(), tab: z.number().int().positive().optional(), pane: z.number().int().positive().optional() }).safeParse(parameters);
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(setSkill(parsed.data));
    },
    startAgent: async (parameters: unknown) => {
        const parsed = z.object({
            project: z.string().min(1),
            tab: z.number().int().positive().optional(),
            provider: z.string().optional(),
            model: z.string().optional(),
        }).safeParse(parameters);
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(await newAgent(parsed.data));
    },

    splitPane: async (parameters: unknown) => {
        const parsed = z.object({
            direction: z.enum(['right', 'down']),
            tab: z.number().int().positive().optional(),
            pane: z.number().int().positive().optional(),
        }).safeParse(parameters);
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(splitPane(parsed.data));
    },

    switchToTab: async (parameters: unknown) => {
        const parsed = z.object({ tab: z.number().int().positive() }).safeParse(parameters);
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(switchToTab(parsed.data.tab));
    },

    focusPane: async (parameters: unknown) => {
        const parsed = z.object({
            pane: z.number().int().positive(),
            tab: z.number().int().positive().optional(),
        }).safeParse(parameters);
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(focusPane(parsed.data.pane, parsed.data.tab));
    },

    renameTab: async (parameters: unknown) => {
        const parsed = z.object({
            tab: z.number().int().positive(),
            name: z.string().min(1),
        }).safeParse(parameters);
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(renameTab(parsed.data.tab, parsed.data.name));
    },

    closePane: async (parameters: unknown) => {
        const parsed = z.object({
            tab: z.number().int().positive().optional(),
            pane: z.number().int().positive().optional(),
        }).safeParse(parameters ?? {});
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(closePane(parsed.data));
    },

    closeTab: async (parameters: unknown) => {
        const parsed = z.object({ tab: z.number().int().positive() }).safeParse(parameters);
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(closeTab(parsed.data.tab));
    },

    listLoops: async (parameters: unknown) => {
        const parsed = z.object({
            tab: z.number().int().positive().optional(),
            pane: z.number().int().positive().optional(),
        }).safeParse(parameters ?? {});
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(listLoops(parsed.data));
    },

    pauseLoop: async (parameters: unknown) => {
        const parsed = z.object({
            name: z.string().min(1).optional(),
            tab: z.number().int().positive().optional(),
            pane: z.number().int().positive().optional(),
        }).safeParse(parameters ?? {});
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(await pauseLoop(parsed.data));
    },

    resumeLoop: async (parameters: unknown) => {
        const parsed = z.object({
            name: z.string().min(1).optional(),
            tab: z.number().int().positive().optional(),
            pane: z.number().int().positive().optional(),
        }).safeParse(parameters ?? {});
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(await resumeLoop(parsed.data));
    },

    cancelLoop: async (parameters: unknown) => {
        const parsed = z.object({
            name: z.string().min(1).optional(),
            tab: z.number().int().positive().optional(),
            pane: z.number().int().positive().optional(),
        }).safeParse(parameters ?? {});
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(await cancelLoop(parsed.data));
    },

    findAgents: async (parameters: unknown) => {
        const parsed = z.object({ query: z.string().optional() }).safeParse(parameters ?? {});
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(findAgents(parsed.data));
    },

    reviveAgent: async (parameters: unknown) => {
        const parsed = z.object({
            name: z.string().min(1).optional(),
            cardId: z.string().min(1).optional(),
            provider: z.enum(['claude', 'codex']).optional(),
        }).safeParse(parameters ?? {});
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(await reviveAgent(parsed.data));
    },

    archiveAgent: async (parameters: unknown) => {
        const parsed = z.object({
            name: z.string().min(1).optional(),
            cardId: z.string().min(1).optional(),
        }).safeParse(parameters ?? {});
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(await archiveAgent(parsed.data));
    },

    wikiSearch: async (parameters: unknown) => {
        const parsed = z.object({
            query: z.string().min(1),
            agent: z.string().min(1).optional(),
        }).safeParse(parameters);
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(await wikiSearch(parsed.data));
    },

    wikiRead: async (parameters: unknown) => {
        const parsed = z.object({
            path: z.string().min(1),
            agent: z.string().min(1).optional(),
        }).safeParse(parameters);
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(await wikiRead(parsed.data));
    },

    wikiList: async (parameters: unknown) => {
        const parsed = z.object({ agent: z.string().min(1).optional() }).safeParse(parameters ?? {});
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(await wikiList(parsed.data));
    },

    think: async (parameters: unknown) => {
        const parsed = z.object({
            question: z.string().min(1),
            context: z.string().optional(),
        }).safeParse(parameters);
        if (!parsed.success) return 'error (invalid parameters)';
        return JSON.stringify(await think(parsed.data));
    },
};
