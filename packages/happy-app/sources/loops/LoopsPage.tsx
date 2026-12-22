import * as React from 'react';
import { ScrollView, View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ItemGroup } from '@/components/ItemGroup';
import { OrbitText } from '@/orbit/Text';
import { t } from '@/text';
import { storage } from '@/sync/storage';
import { usePanesStore, tabLabel, type Tab } from '@/panes/panesStore';
import { focusSession } from '@/panes/commands';

import { LoopRow } from './LoopRow';
import { startLoopsSync } from './loopsSync';
import { groupLoops, type LoopSessionGroup } from './loopGroups';
import { useAllLoops } from './loopsStore';
import { useNow } from './useNow';

type SessionsMap = ReturnType<typeof storage.getState>['sessions'];

function agentName(sessions: SessionsMap, sessionId: string): string {
    return sessions[sessionId]?.metadata?.summary?.text?.trim() || t('sidebar.untitledAgent');
}

export function LoopsPage() {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const insets = useSafeAreaInsets();
    const loops = useAllLoops();
    const tabs = usePanesStore((s) => s.tabs);
    const sessions = storage((s) => s.sessions);

    React.useEffect(() => { startLoopsSync(); }, []);

    const now = useNow(loops.length > 0, 1000);

    const { tabGroups, unassigned } = React.useMemo(
        () => groupLoops(loops, tabs, { agent: (sid) => agentName(sessions, sid), tab: (tab, i) => tabLabel(tab as Tab, i) }),
        [loops, tabs, sessions],
    );

    const onRowPress = React.useCallback((sessionId: string) => {
        focusSession(sessionId);
    }, []);

    if (loops.length === 0) {
        return (
            <View style={{ flex: 1, backgroundColor: o.colors.space }}>
                <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: o.space[6], gap: o.space[2] }}>
                    <OrbitText variant="head" weight="semibold" style={{ textAlign: 'center' }}>{t('loopsPage.emptyTitle')}</OrbitText>
                    <OrbitText variant="label" tone="soft" style={{ textAlign: 'center', maxWidth: 340 }}>{t('loopsPage.emptyBody')}</OrbitText>
                </View>
            </View>
        );
    }

    const renderGroup = (key: string, label: string, groups: LoopSessionGroup[]) => (
        <ItemGroup key={key} title={label}>
            {groups.flatMap((group) => group.loops.map((loop) => (
                <LoopRow key={loop.id} loop={loop} now={now} agent={group.agent} onPress={() => onRowPress(loop.sessionId)} />
            )))}
        </ItemGroup>
    );

    return (
        <View style={{ flex: 1, backgroundColor: o.colors.space }}>
            <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={{
                    paddingBottom: insets.bottom + o.space[6],
                    maxWidth: 640,
                    alignSelf: 'center',
                    width: '100%',
                }}
                showsVerticalScrollIndicator={false}
            >
                {tabGroups.map((tab) => renderGroup(tab.key, tab.label, tab.sessions))}
                {unassigned.length > 0 && renderGroup('unassigned', t('loopsPage.unassigned'), unassigned)}
            </ScrollView>
        </View>
    );
}
