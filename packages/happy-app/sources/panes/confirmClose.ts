import { Modal } from '@/modal';
import { storage } from '@/sync/storage';
import { t } from '@/text';
import { projectLabel } from '@/agents/agentSearch';
import { agentRowIdentity } from '@/components/fleetAttention';

import { collectLeaves } from './paneTree';
import { tabLabel, usePanesStore } from './panesStore';

export interface CloseImpact {
    label: string;
    stopping: number;
}

function isLive(sessionId: string): boolean {
    return storage.getState().sessions[sessionId]?.active === true;
}

function agentName(sessionId: string): string {
    const meta = storage.getState().sessions[sessionId]?.metadata;
    return agentRowIdentity({
        summary: meta?.summary?.text,
        project: meta?.path ? projectLabel(meta.path, meta.homeDir ?? undefined) : '',
    }).name;
}

function countStopped(sessionIds: string[], closingLeafIds: Set<string>): number {
    const survivors = new Set<string>();
    for (const tab of usePanesStore.getState().tabs) {
        for (const leaf of collectLeaves(tab.root)) {
            if (!closingLeafIds.has(leaf.id) && leaf.sessionId) survivors.add(leaf.sessionId);
        }
    }
    return [...new Set(sessionIds)]
        .filter((id) => id && !survivors.has(id) && isLive(id))
        .length;
}

export function tabCloseImpact(tabId: string): CloseImpact | null {
    const { tabs } = usePanesStore.getState();
    if (tabs.length <= 1) return null;
    const index = tabs.findIndex((tb) => tb.id === tabId);
    if (index === -1) return null;

    const leaves = collectLeaves(tabs[index].root);
    return {
        label: tabLabel(tabs[index], index),
        stopping: countStopped(leaves.map((l) => l.sessionId), new Set(leaves.map((l) => l.id))),
    };
}

export function paneCloseImpact(leafId: string): CloseImpact | null {
    const { root } = usePanesStore.getState();
    if (!root) return null;
    const leaves = collectLeaves(root);
    if (leaves.length <= 1) return null;

    const leaf = leaves.find((l) => l.id === leafId);
    if (!leaf) return null;
    if (leaf.pending || !leaf.sessionId) return null;

    return {
        label: agentName(leaf.sessionId),
        stopping: countStopped([leaf.sessionId], new Set([leaf.id])),
    };
}

async function ask(impact: CloseImpact | null, kind: 'tab' | 'pane'): Promise<boolean> {
    if (!impact || impact.stopping === 0) return true;
    return Modal.confirm(
        t('panes.closeConfirmTitle', { name: impact.label }),
        kind === 'tab'
            ? t('panes.closeTabConfirmBody', { count: impact.stopping })
            : t('panes.closePaneConfirmBody'),
        {
            confirmText: kind === 'tab' ? t('panes.closeTabAction') : t('panes.closePaneAction'),
            destructive: true,
        },
    );
}

export function closeTabWithConfirm(tabId: string): void {
    void (async () => {
        if (await ask(tabCloseImpact(tabId), 'tab')) {
            usePanesStore.getState().closeTab(tabId);
        }
    })();
}

export function closePaneWithConfirm(leafId: string): void {
    void (async () => {
        if (await ask(paneCloseImpact(leafId), 'pane')) {
            usePanesStore.getState().closeLeafAndStopSession(leafId);
        }
    })();
}
