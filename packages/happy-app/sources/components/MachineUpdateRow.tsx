import * as React from 'react';
import { View } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import { Text } from '@/components/StyledText';
import { PressableSurface } from '@/components/PressableSurface';
import { MachineBadge } from '@/components/MachineBadge';
import { Modal } from '@/modal';
import { machineUpdateApplyRPC, machineUpdateCheckRPC } from '@/sync/ops';
import { machineUpdateSuccessMessage, type MachineUpdateState } from '@/components/machineUpdatePresentation';
import { t } from '@/text';

const POLL_MS = 5 * 60_000;

function stateWord(state: MachineUpdateState): string | null {
    switch (state.kind) {
        case 'behind': return t('sidebar.machineUpdateAvailable', { count: state.count });
        case 'applying': return t('sidebar.machineUpdating');
        case 'checking': return t('sidebar.machineChecking');
        case 'failed': return t('sidebar.machineUpdateFailed');
        case 'current': return t('sidebar.machineUpToDate');
        case 'unknown': return null;
    }
}

export function useMachineUpdate(machineId: string, online: boolean) {
    const [state, setState] = React.useState<MachineUpdateState>({ kind: 'unknown' });

    const check = React.useCallback(async (silent: boolean) => {
        if (!silent) setState({ kind: 'checking' });
        const result = await machineUpdateCheckRPC(machineId);
        if (!result.ok) {
            if (!silent) setState({ kind: 'failed', message: result.error ?? 'could not reach that machine' });
            return;
        }
        setState((result.behind ?? 0) > 0
            ? { kind: 'behind', count: result.behind ?? 0, dirty: !!result.dirty, commits: result.commits ?? [] }
            : { kind: 'current' });
    }, [machineId]);

    React.useEffect(() => {
        if (!online) return;
        void check(true);
        const timer = setInterval(() => void check(true), POLL_MS);
        return () => clearInterval(timer);
    }, [check, online]);

    const apply = React.useCallback(async () => {
        setState({ kind: 'applying' });
        const result = await machineUpdateApplyRPC(machineId);
        if (!result.ok) {
            setState({ kind: 'failed', message: result.error ?? 'update failed' });
            Modal.alert('Update failed', result.error ?? 'The daemon reported a failure.');
            return;
        }
        setState({ kind: 'current' });
        Modal.alert('Machine updated', machineUpdateSuccessMessage(result));
    }, [machineId]);

    return { state, check, apply };
}

export function MachineUpdateRow({
    machineId,
    name,
    online,
}: {
    machineId: string;
    name: string;
    online: boolean;
}) {
    const { theme } = useUnistyles();
    const { state, check, apply } = useMachineUpdate(machineId, online);

    const actionable = online && (state.kind === 'behind' || state.kind === 'failed');

    const onPress = React.useCallback(() => {
        if (state.kind === 'behind') { void apply(); return; }
        if (state.kind === 'failed') { void check(false); }
    }, [state.kind, apply, check]);

    const word = online ? stateWord(state) : null;
    const wordColor =
        state.kind === 'behind' ? theme.colors.success
        : state.kind === 'failed' ? theme.colors.textDestructive
        : theme.colors.textMuted;

    const line = (
        <>
            <MachineBadge name={name} online={online} muted />
            {word ? (
                <Text style={[styles.word, { color: wordColor }]} numberOfLines={1}>
                    {`· ${word}`}
                </Text>
            ) : null}
        </>
    );

    if (!actionable) {
        return (
            <View
                style={styles.row}
                accessibilityLabel={`${name} · ${word ?? t('sidebar.statusOffline')}`}
                accessibilityState={{ busy: state.kind === 'applying' || state.kind === 'checking' }}
            >
                {line}
            </View>
        );
    }

    return (
        <PressableSurface
            onPress={onPress}
            noScale
            style={styles.row}
            accessibilityRole="button"
            accessibilityLabel={
                state.kind === 'behind'
                    ? t('sidebar.machineUpdateA11y', { name, count: state.count })
                    : t('sidebar.machineRetryA11y', { name })
            }
        >
            {line}
        </PressableSurface>
    );
}

const styles = StyleSheet.create((theme) => ({
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xs,
        paddingHorizontal: theme.spacing.lg,
        paddingVertical: theme.spacing.xs,
        minWidth: 0,
    },
    word: {
        fontFamily: theme.typography.family.sans,
        fontSize: theme.typography.size.footnote,
        lineHeight: theme.typography.lineHeight.footnote,
        color: theme.colors.textMuted,
        flexShrink: 0,
    },
}));
