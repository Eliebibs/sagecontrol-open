import * as React from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { useUnistyles } from 'react-native-unistyles';

import { OrbitIcon, OrbitRow, OrbitSheet, OrbitText, StatusGlyph, StatusWord, type StatusState } from '@/orbit';
import { storage } from '@/sync/storage';
import { usePanesStore, tabLabel } from '@/panes/panesStore';
import { projectLabel } from '@/agents/agentSearch';
import type { AgentCard } from '@/agents/agentsStore';
import { liveEpisodeSessionId } from '@/agents/agentFormat';
import { restoreAgentToTab } from '@/agents/agentControl';
import { t } from '@/text';
import { useParkedAgents } from './usePhoneFleet';

function useParkedState(card: AgentCard): StatusState {
    const sid = liveEpisodeSessionId(card);
    return storage((s) => {
        if (!sid) return 'off';
        const session = s.sessions[sid];
        if (Object.keys(session?.agentState?.requests ?? {}).length > 0) return 'needsYou';
        if (s.unreadSessionIds.has(sid)) return 'readyUnread';
        if (!session?.active) return 'off';
        return session.thinking ? 'working' : 'ready';
    });
}

function ParkedRow({ card, onPress }: { card: AgentCard; onPress: () => void }) {
    const state = useParkedState(card);
    return (
        <OrbitRow
            leading={<StatusGlyph state={state} />}
            title={card.name || t('sidebar.untitledAgent')}
            subtitle={card.projectPath ? projectLabel(card.projectPath) : undefined}
            trailing={<StatusWord state={state} />}
            onPress={onPress}
        />
    );
}

function SpacePicker({ card, onDone }: { card: AgentCard; onDone: () => void }) {
    const { theme } = useUnistyles();
    const tabs = usePanesStore((s) => s.tabs);
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);

    const commit = async (target: { tabId: string } | { newTab: true }) => {
        setBusy(true);
        setError(null);
        const result = await restoreAgentToTab(card, target);
        if (result.ok) { onDone(); return; }
        setBusy(false);
        setError(result.error ?? t('phone.bringBackFailed'));
    };

    return (
        <View style={{ gap: theme.orbit.space[1] }}>
            {busy ? <OrbitText variant="label" tone="soft">{t('phone.bringBackBusy')}</OrbitText> : null}
            {error ? <OrbitText variant="label" tone="danger">{error}</OrbitText> : null}
            {tabs.map((tab, i) => (
                <OrbitRow
                    key={tab.id}
                    leading={<OrbitIcon name="split" tone="soft" />}
                    title={tabLabel(tab, i)}
                    onPress={busy ? undefined : () => { void commit({ tabId: tab.id }); }}
                />
            ))}
            <OrbitRow
                leading={<OrbitIcon name="plus" tone="soft" />}
                title={t('phone.newSpace')}
                onPress={busy ? undefined : () => { void commit({ newTab: true }); }}
            />
        </View>
    );
}

export function ParkedSection() {
    const parked = useParkedAgents();
    const [open, setOpen] = React.useState(false);
    const [picking, setPicking] = React.useState<AgentCard | null>(null);

    const needsYou = storage(useShallow((s) => parked.filter((c) => {
        const sid = liveEpisodeSessionId(c);
        return !!sid && Object.keys(s.sessions[sid]?.agentState?.requests ?? {}).length > 0;
    }).length));

    if (parked.length === 0) return null;

    return (
        <View>
            <OrbitRow
                leading={<OrbitIcon name={open ? 'chevronDown' : 'chevronRight'} tone="soft" size={16} />}
                title={t('phone.parked')}
                trailing={(
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        {needsYou > 0 ? <StatusGlyph state="needsYou" /> : null}
                        <OrbitText variant="label" tone="soft">{parked.length}</OrbitText>
                    </View>
                )}
                onPress={() => setOpen((v) => !v)}
            />
            {open ? parked.map((card) => <ParkedRow key={card.id} card={card} onPress={() => setPicking(card)} />) : null}
            <OrbitSheet
                visible={!!picking}
                onClose={() => setPicking(null)}
                title={picking ? t('phone.bringBackTo', { name: picking.name || t('sidebar.untitledAgent') }) : undefined}
            >
                {picking ? <SpacePicker card={picking} onDone={() => setPicking(null)} /> : null}
            </OrbitSheet>
        </View>
    );
}
