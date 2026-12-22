import * as React from 'react';
import { View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

import { pathBasename } from '@/fleet/fleetModel';
import { OrbitButton, OrbitChip, OrbitField, OrbitSheet, OrbitText } from '@/orbit';
import { storage } from '@/sync/storage';
import { t } from '@/text';
import { isMachineOnline } from '@/utils/machineUtils';
import type { RepoWorkspace } from './model';
import { createWorkspace } from './ops';
import { knownRepos, refreshRepoWorkspaces } from './store';

export interface WorkspaceTarget { machineId: string; repoPath: string }

function useTargets(visible: boolean): WorkspaceTarget[] {
    return React.useMemo(() => {
        if (!visible) return [];
        return Object.values(storage.getState().machines)
            .filter((m) => m && isMachineOnline(m))
            .flatMap((m) => knownRepos(m.id).map((repoPath) => ({ machineId: m.id, repoPath })));
    }, [visible]);
}

export function NewWorkspaceSheet({ visible, preferred, onClose, onCreated }: {
    visible: boolean;
    preferred?: WorkspaceTarget | null;
    onClose: () => void;
    onCreated: (workspace: RepoWorkspace) => void;
}) {
    const { theme } = useUnistyles();
    const s = theme.orbit.space;
    const targets = useTargets(visible);
    const [target, setTarget] = React.useState<WorkspaceTarget | null>(null);
    const [name, setName] = React.useState('');
    const [charter, setCharter] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);

    React.useEffect(() => {
        if (!visible) return;
        setName(''); setCharter(''); setBusy(false); setError(null);
        setTarget(preferred ?? targets[0] ?? null);
    }, [visible, preferred, targets]);

    const create = async () => {
        if (!target) return;
        setBusy(true); setError(null);
        const result = await createWorkspace(target.machineId, target.repoPath, name, charter);
        setBusy(false);
        if (!result.ok) { setError(result.error); return; }
        void refreshRepoWorkspaces();
        onCreated(result.workspace);
    };

    const title = preferred ? t('repoWorkspaces.newWorkspaceIn', { repo: pathBasename(preferred.repoPath) }) : t('repoWorkspaces.newWorkspace');
    return (
        <OrbitSheet visible={visible} onClose={onClose} title={title}>
            {targets.length === 0 && !preferred ? (
                <OrbitText variant="body" tone="soft">{t('repoWorkspaces.noRepos')}</OrbitText>
            ) : (
                <View style={{ gap: s[3] }}>
                    {preferred ? null : (
                        <View style={{ gap: s[2] }}>
                            <OrbitText variant="micro" tone="soft" weight="semibold" uppercase>{t('repoWorkspaces.repo')}</OrbitText>
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: s[2] }}>
                                {targets.map((option) => (
                                    <OrbitChip
                                        key={`${option.machineId}|${option.repoPath}`}
                                        label={pathBasename(option.repoPath)}
                                        active={option.machineId === target?.machineId && option.repoPath === target?.repoPath}
                                        onPress={() => setTarget(option)}
                                    />
                                ))}
                            </View>
                        </View>
                    )}
                    <OrbitField value={name} onChangeText={setName} placeholder={t('repoWorkspaces.namePlaceholder')} accessibilityLabel={t('repoWorkspaces.name')} autoFocus />
                    <OrbitField multiline value={charter} onChangeText={setCharter} placeholder={t('repoWorkspaces.charterPlaceholder')} accessibilityLabel={t('repoWorkspaces.charter')} />
                    <OrbitText variant="label" tone="faint">{t('repoWorkspaces.charterHint')}</OrbitText>
                    {error ? <OrbitText variant="label" tone="danger">{error}</OrbitText> : null}
                    <OrbitButton variant="primary" size="lg" label={t('repoWorkspaces.create')} loading={busy} disabled={!target || !name.trim() || !charter.trim()} onPress={() => { void create(); }} />
                </View>
            )}
        </OrbitSheet>
    );
}
