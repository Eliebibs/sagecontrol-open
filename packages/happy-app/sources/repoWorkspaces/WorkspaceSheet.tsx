import * as React from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

import { MarkdownView } from '@/components/markdown/MarkdownView';
import type { FleetAgent } from '@/fleet/fleetModel';
import { useFleetAgents } from '@/fleet/useFleet';
import { Hairline, OrbitButton, OrbitField, OrbitIconButton, OrbitRow, OrbitSheet, OrbitText, StatusGlyph, statusLabel } from '@/orbit';
import { t } from '@/text';
import { setAgentWorkspace, startAgentInWorkspace } from './actions';
import type { RepoWorkspace } from './model';
import { readBoard, readCharter, saveBoard, saveCharter } from './ops';
import { useMembership } from './store';

export function WorkspaceSheet({ workspace, onClose, onOpenAgent }: {
    workspace: RepoWorkspace | null;
    onClose: () => void;
    onOpenAgent: (sessionId: string) => void;
}) {
    const { theme } = useUnistyles();
    const s = theme.orbit.space;
    const { height } = useWindowDimensions();
    const fleet = useFleetAgents();
    const members = useMembership();
    const agents = React.useMemo(
        () => (workspace ? fleet.filter((a) => a.machineId === workspace.machineId && members.get(a.sessionId) === workspace.path) : []),
        [fleet, members, workspace],
    );
    const joinable = React.useMemo(
        () => (workspace ? fleet.filter((a) => a.machineId === workspace.machineId && !members.has(a.sessionId)
            && (a.projectPath === workspace.repoPath || a.projectPath.startsWith(`${workspace.repoPath}/`))) : []),
        [fleet, members, workspace],
    );
    const [adding, setAdding] = React.useState(false);

    const [charter, setCharter] = React.useState<string | null>(null);
    const [savedCharter, setSavedCharter] = React.useState('');
    const [board, setBoard] = React.useState<string | null>(null);
    const [savedBoard, setSavedBoard] = React.useState('');
    const [editingBoard, setEditingBoard] = React.useState(false);
    const [busy, setBusy] = React.useState<'charter' | 'board' | 'agent' | 'member' | null>(null);
    const [error, setError] = React.useState<string | null>(null);

    React.useEffect(() => {
        setCharter(null); setBoard(null); setEditingBoard(false); setBusy(null); setError(null); setAdding(false);
        if (!workspace) return;
        let current = true;
        void Promise.all([readCharter(workspace), readBoard(workspace)]).then(([c, b]) => {
            if (!current) return;
            if (!c.ok || !b.ok) { setError(!c.ok ? c.error : !b.ok ? b.error : null); }
            setCharter(c.ok ? c.charter : ''); setSavedCharter(c.ok ? c.charter : '');
            setBoard(b.ok ? b.board : ''); setSavedBoard(b.ok ? b.board : '');
        });
        return () => { current = false; };
    }, [workspace]);

    const save = async (what: 'charter' | 'board') => {
        if (!workspace || charter === null || board === null) return;
        setBusy(what); setError(null);
        const result = what === 'charter' ? await saveCharter(workspace, charter) : await saveBoard(workspace, board);
        setBusy(null);
        if (!result.ok) { setError(result.error); return; }
        if (what === 'charter') setSavedCharter(charter); else { setSavedBoard(board); setEditingBoard(false); }
    };

    const startAgent = async () => {
        if (!workspace) return;
        setBusy('agent'); setError(null);
        const result = await startAgentInWorkspace(workspace);
        setBusy(null);
        if (!result.ok) { setError(result.error); return; }
        onClose();
        onOpenAgent(result.sessionId);
    };

    const open = (agent: FleetAgent) => { onClose(); onOpenAgent(agent.sessionId); };

    const setMember = async (agent: FleetAgent, joining: boolean) => {
        if (!workspace) return;
        setBusy('member'); setError(null);
        const result = await setAgentWorkspace(agent.machineId, agent.sessionId, joining ? workspace : null);
        setBusy(null);
        if (!result.ok) setError(result.error);
    };

    return (
        <OrbitSheet visible={!!workspace} onClose={onClose} title={workspace?.name}>
            {workspace ? (
                <ScrollView style={{ maxHeight: Math.round(height * 0.72) }} contentContainerStyle={{ gap: s[3] }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                    <OrbitText variant="label" tone="faint" numberOfLines={1} selectable>{workspace.path}</OrbitText>
                    {error ? <OrbitText variant="label" tone="danger">{error}</OrbitText> : null}

                    <View style={{ gap: s[2] }}>
                        <OrbitText variant="micro" tone="soft" weight="semibold" uppercase>{t('repoWorkspaces.charter')}</OrbitText>
                        {charter === null ? (
                            <OrbitText variant="label" tone="faint">{t('repoWorkspaces.loading')}</OrbitText>
                        ) : (
                            <>
                                <OrbitField multiline value={charter} onChangeText={setCharter} placeholder={t('repoWorkspaces.charterPlaceholder')} accessibilityLabel={t('repoWorkspaces.charter')} />
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: s[2] }}>
                                    <View style={{ flex: 1 }}><OrbitText variant="label" tone="faint">{t('repoWorkspaces.charterHint')}</OrbitText></View>
                                    <OrbitButton
                                        variant={charter === savedCharter ? 'quiet' : 'primary'} size="sm"
                                        label={charter === savedCharter ? t('repoWorkspaces.saved') : t('repoWorkspaces.save')}
                                        disabled={charter === savedCharter || !charter.trim()} loading={busy === 'charter'}
                                        onPress={() => { void save('charter'); }}
                                    />
                                </View>
                            </>
                        )}
                    </View>

                    <Hairline />
                    <View style={{ gap: s[2] }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <View style={{ flex: 1 }}><OrbitText variant="micro" tone="soft" weight="semibold" uppercase>{t('repoWorkspaces.board')}</OrbitText></View>
                            {board === null ? null : editingBoard ? (
                                <OrbitButton variant="primary" size="sm" label={t('repoWorkspaces.save')} loading={busy === 'board'} disabled={board === savedBoard} onPress={() => { void save('board'); }} />
                            ) : (
                                <OrbitButton variant="quiet" size="sm" label={t('repoWorkspaces.edit')} onPress={() => setEditingBoard(true)} />
                            )}
                        </View>
                        {board === null ? (
                            <OrbitText variant="label" tone="faint">{t('repoWorkspaces.loading')}</OrbitText>
                        ) : editingBoard ? (
                            <OrbitField multiline verbatim value={board} onChangeText={setBoard} accessibilityLabel={t('repoWorkspaces.board')} />
                        ) : board.trim() ? (
                            <MarkdownView markdown={board} />
                        ) : (
                            <OrbitText variant="label" tone="faint">{t('repoWorkspaces.boardEmpty')}</OrbitText>
                        )}
                    </View>

                    <Hairline />
                    <View style={{ gap: s[1] }}>
                        <OrbitText variant="micro" tone="soft" weight="semibold" uppercase>{t('repoWorkspaces.agents')}</OrbitText>
                        {agents.length === 0 ? <OrbitText variant="label" tone="faint">{t('repoWorkspaces.noAgents')}</OrbitText> : null}
                        {agents.map((agent) => (
                            <View key={agent.sessionId} style={{ flexDirection: 'row', alignItems: 'center' }}>
                                <View style={{ flex: 1, minWidth: 0 }}>
                                    <OrbitRow
                                        leading={<View style={{ width: theme.orbit.size.glyph + 8, alignItems: 'center' }}><StatusGlyph state={agent.state} /></View>}
                                        title={agent.name}
                                        subtitle={statusLabel(agent.state)}
                                        onPress={() => open(agent)}
                                    />
                                </View>
                                <OrbitIconButton icon="close" size="sm" disabled={busy === 'member'} accessibilityLabel={t('repoWorkspaces.removeAgent', { name: agent.name })} onPress={() => { void setMember(agent, false); }} />
                            </View>
                        ))}
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: s[2], paddingTop: s[1] }}>
                            <OrbitButton variant="secondary" size="md" icon="plus" label={busy === 'agent' ? t('repoWorkspaces.starting') : t('repoWorkspaces.newAgent')} loading={busy === 'agent'} onPress={() => { void startAgent(); }} />
                            {joinable.length > 0 ? (
                                <OrbitButton variant="quiet" size="md" label={adding ? t('repoWorkspaces.done') : t('repoWorkspaces.addExisting')} onPress={() => setAdding((v) => !v)} />
                            ) : null}
                        </View>
                        {adding ? joinable.map((agent) => (
                            <OrbitRow
                                key={agent.sessionId}
                                leading={<View style={{ width: theme.orbit.size.glyph + 8, alignItems: 'center' }}><StatusGlyph state={agent.state} /></View>}
                                title={agent.name}
                                subtitle={t('repoWorkspaces.addHint')}
                                onPress={busy === 'member' ? undefined : () => { void setMember(agent, true); }}
                            />
                        )) : null}
                    </View>
                </ScrollView>
            ) : null}
        </OrbitSheet>
    );
}
