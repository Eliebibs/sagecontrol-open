import * as React from 'react';
import { View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

import { pathBasename } from '@/fleet/fleetModel';
import { useFleetAgents } from '@/fleet/useFleet';
import { OrbitButton, OrbitIcon, OrbitRow, OrbitText, StatusGlyph } from '@/orbit';
import { collectLeaves } from '@/panes/paneTree';
import { usePanesStore } from '@/panes/panesStore';
import { groupFleetByRepo, type RepoWorkspace } from '@/repoWorkspaces/model';
import { NewWorkspaceSheet } from '@/repoWorkspaces/NewWorkspaceSheet';
import { useMembership, useRepoWorkspaces, useWorkspacesFresh } from '@/repoWorkspaces/store';
import { WorkspaceSheet } from '@/repoWorkspaces/WorkspaceSheet';
import { useHydration } from '@/sync/hydration';
import { t } from '@/text';
import { useOpenAgent } from './usePhoneFleet';

export function WorkspacesBlock() {
    const { theme } = useUnistyles();
    const s = theme.orbit.space;
    const workspaces = useRepoWorkspaces((st) => st.workspaces);
    const agents = useFleetAgents();
    const openAgent = useOpenAgent();
    useWorkspacesFresh(useHydration() === 'live');
    const [details, setDetails] = React.useState<RepoWorkspace | null>(null);
    const [creating, setCreating] = React.useState(false);

    const members = useMembership();
    const entries = React.useMemo(
        () => groupFleetByRepo(agents, workspaces, members).flatMap((repo) => repo.workspaces.map((entry) => ({ ...entry, repo: repo.label }))),
        [agents, workspaces, members],
    );

    const open = React.useCallback((sessionId: string) => {
        for (const tab of usePanesStore.getState().tabs) {
            const leaf = collectLeaves(tab.root).find((l) => l.sessionId === sessionId);
            if (leaf) { openAgent(tab.id, leaf.id, sessionId); return; }
        }
    }, [openAgent]);

    return (
        <View>
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: s[1], minHeight: theme.orbit.size.touch }}>
                <View style={{ flex: 1 }}>
                    <OrbitText variant="micro" tone="soft" weight="semibold" uppercase>{t('repoWorkspaces.section')}</OrbitText>
                </View>
                <OrbitButton variant="quiet" size="md" icon="plus" haptic="selection" label={t('repoWorkspaces.newWorkspace')} onPress={() => setCreating(true)} />
            </View>
            {entries.map((entry) => (
                <OrbitRow
                    key={entry.workspace.path}
                    leading={entry.agents.length > 0 ? <StatusGlyph state={entry.topState} /> : <OrbitIcon name="workspace" tone="soft" />}
                    title={entry.workspace.name}
                    subtitle={`${entry.repo || pathBasename(entry.workspace.repoPath)} · ${t('repoWorkspaces.agentCount', { count: entry.agents.length })}`}
                    trailing={<OrbitIcon name="chevronRight" size={theme.orbit.size.iconSmall} tone="faint" />}
                    haptic="selection"
                    onPress={() => setDetails(entry.workspace)}
                />
            ))}
            <WorkspaceSheet workspace={details} onClose={() => setDetails(null)} onOpenAgent={open} />
            <NewWorkspaceSheet
                visible={creating}
                onClose={() => setCreating(false)}
                onCreated={(workspace) => { setCreating(false); setDetails(workspace); }}
            />
        </View>
    );
}
