import * as React from 'react';
import { Platform, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useUnistyles } from 'react-native-unistyles';

import { OrbitButton, OrbitText, SkeletonFleet } from '@/orbit';
import { useHydration } from '@/sync/hydration';
import { useAuth } from '@/auth/AuthContext';
import { useFleetAttention } from '@/components/fleetAttention';
import { CommandPalette } from '@/components/CommandPalette/CommandPalette';
import { getPreferredShortcutModifier } from '@/keyboard/shortcuts';
import { Modal } from '@/modal';
import { useAllMachines } from '@/sync/storage';
import { t } from '@/text';
import { isMachineOnline } from '@/utils/machineUtils';
import { isTauri } from '@/utils/isTauri';

import { emptyStageCopy } from './emptyModel';

export function EmptyStage() {
    const { theme } = useUnistyles();
    const s = theme.orbit.space;
    const router = useRouter();
    const { logout } = useAuth();
    const machines = useAllMachines({ includeOffline: true });
    const fleet = useFleetAttention();
    const hydration = useHydration();
    const copy = emptyStageCopy({
        machineOnline: machines.some((m) => isMachineOnline(m)),
        working: fleet.working.length,
        needs: fleet.needsYou.length,
    });

    const jump = React.useCallback(() => {
        if (Platform.OS !== 'web') return;
        Modal.show({
            component: CommandPalette,
            props: {
                logout,
                modifier: getPreferredShortcutModifier(typeof navigator === 'undefined' ? undefined : navigator),
                browserSafe: Platform.OS === 'web' && !isTauri(),
            },
        } as never);
    }, [logout]);

    const title = copy.kind === 'noMachine'
        ? t('stage.empty.noMachine')
        : copy.kind === 'busy'
            ? t('stage.empty.busy', { working: copy.working, needs: copy.needs })
            : t('stage.empty.quiet');

    if (hydration === 'cold') {
        return (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.orbit.colors.space }} testID="empty-stage">
                <View style={{ width: 280 }}><SkeletonFleet label={t('fleetRail.loadingFleet')} rows={3} /></View>
            </View>
        );
    }

    return (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: s[4], padding: s[5], backgroundColor: theme.orbit.colors.space }} testID="empty-stage">
            <View style={{ alignItems: 'center', gap: s[1] }}>
                <OrbitText variant="title">{title}</OrbitText>
                {copy.kind === 'noMachine' ? <OrbitText variant="label" tone="soft">{t('stage.empty.noMachineHint')}</OrbitText> : null}
            </View>
            <View style={{ alignItems: 'center', gap: s[2] }}>
                <OrbitButton variant="primary" size="lg" label={t('stage.empty.newAgent')} kbd="⌘N" onPress={() => router.navigate('/new')} />
                {Platform.OS === 'web' ? <OrbitButton variant="quiet" label={t('stage.empty.jump')} kbd="⌘K" onPress={jump} /> : null}
            </View>
        </View>
    );
}
