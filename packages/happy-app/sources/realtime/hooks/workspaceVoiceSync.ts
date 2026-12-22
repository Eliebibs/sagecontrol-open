import { describeWorkspace } from '@/panes/commands';
import { usePanesStore } from '@/panes/panesStore';
import { collectLeaves } from '@/panes/paneTree';

import type { WorkspaceSnapshot } from './workspaceDiff';

export { diffWorkspace, focusTargetFrom } from './workspaceDiff';
export type { WorkspaceSnapshot, FocusTarget, SnapshotTab, SnapshotPane } from './workspaceDiff';

export function snapshotWorkspace(): WorkspaceSnapshot {
    const view = describeWorkspace();
    const { tabs } = usePanesStore.getState();
    return view.tabs.map((t, i) => {
        const storeTab = tabs[i];
        const leaves = storeTab ? collectLeaves(storeTab.root) : [];
        return {
            tabId: storeTab?.id ?? `tab-${t.tab}`,
            tabNumber: t.tab,
            name: t.name,
            active: t.active,
            focusedLeafId: storeTab?.focusedLeafId ?? null,
            panes: t.panes.map((p, j) => ({
                leafId: leaves[j]?.id ?? `${storeTab?.id ?? t.tab}-pane-${p.pane}`,
                sessionId: p.sessionId,
                paneNumber: p.pane,
                name: p.name,
                attention: p.attention,
                loops: p.loops.map((l) => ({ id: l.id, name: l.name, state: l.state, fireCount: l.fireCount })),
                charter: p.charter,
            })),
        };
    });
}
