import { router } from 'expo-router';
import { Modal } from '@/modal';
import { navigateToWorkspaceSession } from '@/navigation/workspace-navigation';
import { machineSpawnNewSession, sessionKill, sessionSetAgentModes } from '@/sync/ops';
import { storage } from '@/sync/storage';
import { sync } from '@/sync/sync';
import { isMachineOnline } from '@/utils/machineUtils';

import { collectLeaves, findLeaf, type PaneLaunch, type PanePending } from './paneTree';
import { usePanesStore, type SplitDirection } from './panesStore';

const KNOWN_AGENTS = ['claude', 'codex', 'gemini', 'openclaw', 'agy', 'kimi'] as const;
type KnownAgent = (typeof KNOWN_AGENTS)[number];

function agentFromFlavor(flavor: string | null | undefined): KnownAgent | undefined {
    if (!flavor) return undefined;
    if (flavor === 'gpt' || flavor === 'openai') return 'codex';
    return (KNOWN_AGENTS as readonly string[]).includes(flavor) ? (flavor as KnownAgent) : undefined;
}

type SpawnCtx = { machineId: string; directory: string; agent?: KnownAgent; launch?: PaneLaunch };

async function spawnIntoPane(leafId: string, ctx: SpawnCtx): Promise<void> {
    try {
        const launch = ctx.launch;
        const result = await machineSpawnNewSession({
            machineId: ctx.machineId,
            directory: ctx.directory,
            agent: ctx.agent,
            ...(launch?.approvedNewDirectoryCreation ? { approvedNewDirectoryCreation: true } : {}),
            ...(launch?.permissionMode ? { permissionMode: launch.permissionMode } : {}),
            ...(launch?.modelMode ? { modelMode: launch.modelMode } : {}),
            ...(launch?.effortLevel ? { effortLevel: launch.effortLevel } : {}),
        });

        if (result.type === 'requestToApproveDirectoryCreation') {
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const { t } = require('@/text') as typeof import('@/text');
            const approved = await Modal.confirm(
                'Create Directory?',
                `The directory '${result.directory}' does not exist. Would you like to create it?`,
                { cancelText: t('common.cancel'), confirmText: t('common.create') },
            );
            if (!approved) {
                usePanesStore.getState().closeLeaf(leafId);
                return;
            }
            return spawnIntoPane(leafId, { ...ctx, launch: { ...launch, approvedNewDirectoryCreation: true } });
        }

        if (result.type !== 'success' || !result.sessionId) {
            const message = result.type === 'error' && result.errorMessage
                ? result.errorMessage
                : 'The machine did not start a new session.';
            usePanesStore.getState().failPendingPane(leafId, message);
            return;
        }

        usePanesStore.getState().claimSession(result.sessionId);
        await sync.refreshSessions();

        if (launch?.modesPatch && Object.keys(launch.modesPatch).length > 0) {
            void sessionSetAgentModes(result.sessionId, launch.modesPatch);
        }
        const launchPrompt = launch?.prompt?.trim() ?? '';
        const paneStillOpen = usePanesStore.getState().tabs.some((tab) => tab.root && findLeaf(tab.root, leafId));
        const firstSend = paneStillOpen && (launchPrompt || (launch?.attachments?.length ?? 0) > 0)
            ? sync.sendMessage(result.sessionId, launchPrompt, {
                source: 'new_session',
                attachments: launch?.attachments as NonNullable<Parameters<typeof sync.sendMessage>[2]>['attachments'],
            }).catch(() => false)
            : null;

        const landed = usePanesStore.getState().resolvePendingPane(leafId, result.sessionId);
        if (!landed) {
            usePanesStore.getState().releaseSession(result.sessionId);
            void sessionKill(result.sessionId).catch(() => { });
            return;
        }

        if (typeof location !== 'undefined' && location.pathname === '/') {
            navigateToWorkspaceSession(router, result.sessionId);
        }

        if (firstSend) await firstSend;
    } catch (error) {
        usePanesStore.getState().failPendingPane(
            leafId,
            error instanceof Error ? error.message : 'Failed to start a new session.',
        );
    }
}

export function startAgentInNewTab(ctx: { machineId: string; directory: string; agent?: string; launch?: PaneLaunch }): string {
    const pending: PanePending = {
        state: 'spawning',
        machineId: ctx.machineId,
        directory: ctx.directory,
        agent: ctx.agent,
        launch: ctx.launch,
    };
    const leafId = usePanesStore.getState().newTabPending(pending);
    void spawnIntoPane(leafId, { machineId: ctx.machineId, directory: ctx.directory, agent: agentFromFlavor(ctx.agent), launch: ctx.launch });
    return leafId;
}

export async function splitWithNewSession(direction: SplitDirection): Promise<boolean> {
    const panes = usePanesStore.getState();
    const root = panes.root;
    if (!root) return false;

    const leaves = collectLeaves(root);
    const source = leaves.find((l) => l.id === panes.focusedLeafId) ?? leaves[0];
    if (!source) return false;

    const state = storage.getState();
    const session = state.sessions[source.sessionId];
    const machineId = session?.metadata?.machineId;
    const directory = session?.metadata?.path;

    if (!machineId || !directory) {
        Modal.alert('Cannot split', 'This session has no machine or directory recorded.');
        return false;
    }

    const machine = state.machines?.[machineId];
    if (machine && !isMachineOnline(machine)) {
        Modal.alert('Cannot split', 'That machine is offline, so a new session cannot be started.');
        return false;
    }

    const ctx: SpawnCtx = { machineId, directory, agent: agentFromFlavor(session?.metadata?.flavor) };

    const leafId = usePanesStore.getState().splitPending(direction, ctx);
    if (!leafId) return false;

    void spawnIntoPane(leafId, ctx);
    return true;
}

export function retryPendingSpawn(leafId: string): void {
    const { root } = usePanesStore.getState();
    const leaf = root && findLeaf(root, leafId);
    const pending: PanePending | undefined = leaf?.pending;
    if (!pending) return;

    const ctx: SpawnCtx = {
        machineId: pending.machineId,
        directory: pending.directory,
        agent: agentFromFlavor(pending.agent),
        launch: pending.launch,
    };
    usePanesStore.getState().restartPendingPane(leafId);
    void spawnIntoPane(leafId, ctx);
}

export function dismissPendingPane(leafId: string): void {
    usePanesStore.getState().closeLeaf(leafId);
}
