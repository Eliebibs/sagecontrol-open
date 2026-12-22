import * as React from 'react';
import { SessionListViewItem, useSessionListViewData, useSetting } from '@/sync/storage';
import { tabMemberSessionIds, usePanesStore } from '@/panes/panesStore';

export function useVisibleSessionListViewData(): SessionListViewItem[] | null {
    const data = useSessionListViewData();
    const hideInactiveSessions = useSetting('hideInactiveSessions');
    const tabs = usePanesStore((s) => s.tabs);
    const claimedSessionIds = usePanesStore((s) => s.claimedSessionIds);

    const memberSessionIds = React.useMemo(
        () => new Set([...tabMemberSessionIds(tabs), ...claimedSessionIds]),
        [tabs, claimedSessionIds],
    );

    return React.useMemo(() => {
        if (!data) {
            return data;
        }

        const isMember = (id: string) => memberSessionIds.has(id);

        const result: SessionListViewItem[] = [];
        let hasInactive = false;

        // First pass: add active sessions group and check if inactive sessions exist
        for (const item of data) {
            if (item.type === 'active-sessions') {
                const sessions = item.sessions.filter((row) => !isMember(row.id));
                if (sessions.length > 0) {
                    result.push({ ...item, sessions });
                }
            } else if (item.type === 'session' && !item.session.active) {
                hasInactive = true;
            }
        }

        // Insert archive toggle if there are inactive sessions
        if (hasInactive) {
            result.push({ type: 'archive-toggle', hidden: hideInactiveSessions });
        }

        // If not hiding, add all remaining items (headers, project groups, inactive sessions)
        if (!hideInactiveSessions) {
            let pendingProjectGroup: SessionListViewItem | null = null;

            for (const item of data) {
                if (item.type === 'active-sessions') {
                    continue; // already added
                }

                if (item.type === 'project-group') {
                    pendingProjectGroup = item;
                    continue;
                }

                if (item.type === 'session') {
                    if (isMember(item.session.id)) {
                        continue;
                    }
                    if (!item.session.active) {
                        if (pendingProjectGroup) {
                            result.push(pendingProjectGroup);
                            pendingProjectGroup = null;
                        }
                        result.push(item);
                    }
                    continue;
                }

                pendingProjectGroup = null;

                if (item.type === 'header') {
                    result.push(item);
                }
            }
        }

        return result;
    }, [data, hideInactiveSessions, memberSessionIds]);
}
