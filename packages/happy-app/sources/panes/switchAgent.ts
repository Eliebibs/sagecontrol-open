import { switchProviderInPlace } from './provider-switch';
import { Modal } from '@/modal';
import { machineSpawnNewSession } from '@/sync/ops';
import { storage } from '@/sync/storage';
import { sync } from '@/sync/sync';
import { isMachineOnline } from '@/utils/machineUtils';

import { buildHandoffPrompt, formatTranscript } from './transcriptBridge';

import { usePanesStore } from './panesStore';

export const SWITCHABLE_AGENTS = ['claude', 'codex', 'kimi', 'gemini', 'openclaw'] as const;
export type SwitchableAgent = (typeof SWITCHABLE_AGENTS)[number];

const AGENT_LABELS: Record<SwitchableAgent, string> = {
    claude: 'Claude',
    codex: 'Codex',
    kimi: 'Kimi',
    gemini: 'Gemini',
    openclaw: 'OpenClaw',
};

export function agentLabel(agent: string | null | undefined): string {
    if (!agent) return 'Agent';
    const normalised = normaliseAgent(agent);
    return normalised ? AGENT_LABELS[normalised] : agent;
}

export function normaliseAgent(flavor: string | null | undefined): SwitchableAgent | null {
    if (!flavor) return null;
    if (flavor === 'gpt' || flavor === 'openai') return 'codex';
    return (SWITCHABLE_AGENTS as readonly string[]).includes(flavor)
        ? (flavor as SwitchableAgent)
        : null;
}

export function agentOptions(current: string | null | undefined) {
    const currentKey = normaliseAgent(current);
    return SWITCHABLE_AGENTS.map((agent) => ({
        key: agent,
        name: AGENT_LABELS[agent],
        description: agent === currentKey ? 'Current provider' : (['claude', 'codex'].includes(agent) && ['claude', 'codex'].includes(currentKey ?? '') ? 'Keep this chat and context' : 'Starts a new chat here'),
    }));
}

export async function switchSessionAgent(
    sessionId: string,
    agent: SwitchableAgent,
): Promise<string | null> {
    const state = storage.getState();
    const session = state.sessions[sessionId];
    const machineId = session?.metadata?.machineId;
    const directory = session?.metadata?.path;

    if (!machineId || !directory) {
        Modal.alert('Cannot switch', 'This session has no machine or directory recorded.');
        return null;
    }

    const machine = state.machines?.[machineId];
    if (machine && !isMachineOnline(machine)) {
        Modal.alert('Cannot switch', 'That machine is offline, so a new session cannot be started.');
        return null;
    }

    const currentProvider = normaliseAgent(session?.metadata?.flavor);
    if ((currentProvider === 'claude' || currentProvider === 'codex') && (agent === 'claude' || agent === 'codex')) {
        if (agent === currentProvider) return sessionId;
        const confirmed = await Modal.confirm(`Switch to ${AGENT_LABELS[agent]}?`,
            'Keep this chat, agent charter, and conversation history. The current turn will stop. Long histories are compacted with the complete archive retained.',
            { confirmText: `Switch to ${AGENT_LABELS[agent]}`, destructive: false });
        if (!confirmed) return null;
        try { return await switchProviderInPlace(machineId, sessionId, agent); }
        catch (error) {
            Modal.alert('Provider switch failed', error instanceof Error ? error.message : 'Could not switch providers');
            return null;
        }
    }

    const priorMessages = state.sessionMessages[sessionId]?.messages ?? [];
    const transcript = formatTranscript(priorMessages);
    const carrying = transcript.included > 0;

    const confirmed = await Modal.confirm(
        `Switch to ${AGENT_LABELS[agent]}?`,
        carrying
            ? `Starts a new ${AGENT_LABELS[agent]} agent in ${directory} and hands it this conversation${transcript.dropped > 0 ? ` (the oldest ${transcript.dropped} message(s) are trimmed for length)` : ''}. It continues from here, but it is a fresh agent: tool state and files it had open do not carry, so the first reply may be slower.`
            : `Starts a new ${AGENT_LABELS[agent]} agent in ${directory}. There is nothing to carry over yet.`,
        { confirmText: `Switch to ${AGENT_LABELS[agent]}`, destructive: false },
    );
    if (!confirmed) return null;

    try {
        const result = await machineSpawnNewSession({ machineId, directory, agent });
        if (result.type !== 'success' || !result.sessionId) {
            const message = result.type === 'error' && result.errorMessage
                ? result.errorMessage
                : 'The machine did not start a new session.';
            Modal.alert('Cannot switch', message);
            return null;
        }
        usePanesStore.getState().claimSession(result.sessionId);
        await sync.refreshSessions();

        if (carrying) {
            void sync.sendMessage(result.sessionId, buildHandoffPrompt({
                transcript: transcript.text,
                dropped: transcript.dropped,
                fromAgent: agentLabel(session?.metadata?.flavor),
                directory,
            })).catch(() => {  });
        }

        return result.sessionId;
    } catch (error) {
        Modal.alert('Cannot switch', error instanceof Error ? error.message : 'Failed to start a new session.');
        return null;
    }
}
