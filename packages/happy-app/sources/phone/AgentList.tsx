import * as React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useUnistyles } from 'react-native-unistyles';

import { haptic, OrbitButton, OrbitIcon, OrbitPressable, OrbitRow, OrbitSheet, OrbitText, StatusGlyph } from '@/orbit';
import { usePanesStore } from '@/panes/panesStore';
import { useHydration } from '@/sync/hydration';
import { useNow } from '@/loops/useNow';
import { storage } from '@/sync/storage';
import { backgroundPaneSession } from '@/agents/agentControl';
import { t } from '@/text';
import { AgentRow } from './AgentRow';
import type { FleetRow } from './fleetList';
import { useOpenAgent, useOpenHiddenAgent } from './usePhoneFleet';

export const FLEET_FIRST_PAGE = 30;

export interface FleetSelection {
    active: boolean;
    selected: readonly string[];
    onToggle: (sessionId: string) => void;
}

export function AgentList({ rows, hidden, selection, awaitingDelete, onRequestDelete }: {
    rows: FleetRow[];
    hidden: FleetRow[];
    selection: FleetSelection;
    awaitingDelete: readonly string[];
    onRequestDelete: (rows: FleetRow[]) => void;
}) {
    const { theme } = useUnistyles();
    const router = useRouter();
    const openAgent = useOpenAgent();
    const pending = useHydration() === 'cached';
    const now = useNow(true, 30_000);
    const [showAll, setShowAll] = React.useState(false);
    const [expandedId, setExpandedId] = React.useState<string | null>(null);
    React.useEffect(() => { if (selection.active) setExpandedId(null); }, [selection.active]);
    const [hiddenOpen, setHiddenOpen] = React.useState(false);
    const openHidden = useOpenHiddenAgent();
    const [menu, setMenu] = React.useState<FleetRow | null>(null);
    const menuUnread = storage((s) => (menu ? s.unreadSessionIds.has(menu.sessionId) : false));

    const close = () => setMenu(null);
    const act = (fn: () => void) => () => { close(); fn(); };

    const onOpen = React.useCallback((row: FleetRow) => openAgent(row.tabId, row.leafId, row.sessionId), [openAgent]);
    const onMenu = React.useCallback((row: FleetRow) => { haptic('menu'); setMenu(row); }, []);
    const onToggleInfo = React.useCallback((row: FleetRow) => setExpandedId((id) => (id === row.sessionId ? null : row.sessionId)), []);
    const toggle = selection.onToggle;
    const onToggleSelect = React.useCallback((row: FleetRow) => toggle(row.sessionId), [toggle]);
    const onDelete = React.useCallback((row: FleetRow) => onRequestDelete([row]), [onRequestDelete]);

    const visible = showAll || selection.active ? rows : rows.slice(0, FLEET_FIRST_PAGE);

    return (
        <View>
            {visible.map((row) => (
                <AgentRow
                    key={row.leafId}
                    row={row}
                    pending={pending}
                    now={now}
                    expanded={expandedId === row.sessionId}
                    selecting={selection.active}
                    selected={selection.selected.includes(row.sessionId)}
                    awaitingConfirm={awaitingDelete.includes(row.sessionId)}
                    onOpen={onOpen}
                    onMenu={onMenu}
                    onToggleInfo={onToggleInfo}
                    onToggleSelect={onToggleSelect}
                    onRequestDelete={onDelete}
                />
            ))}
            {visible.length < rows.length ? (
                <View style={{ alignItems: 'flex-start', paddingHorizontal: theme.orbit.space[1], paddingTop: theme.orbit.space[1] }}>
                    <OrbitButton variant="quiet" size="md" haptic="selection" label={t('phone.showAllAgents', { count: rows.length })} onPress={() => setShowAll(true)} />
                </View>
            ) : null}
            {hidden.length > 0 ? (
                <HiddenRows rows={hidden} open={hiddenOpen} onToggle={() => setHiddenOpen((v) => !v)} onOpen={(row) => openHidden(row.tabId, row.sessionId)} />
            ) : null}
            <OrbitSheet visible={!!menu} onClose={close} title={menu?.name}>
                {menu ? (
                    <View style={{ gap: theme.orbit.space[1] }}>
                        <OrbitRow
                            leading={<OrbitIcon name={menuUnread ? 'check' : 'warning'} tone="soft" />}
                            title={menuUnread ? t('phone.markRead') : t('phone.markUnread')}
                            onPress={act(() => {
                                const st = storage.getState();
                                if (menuUnread) st.markSessionRead(menu.sessionId);
                                else st.markSessionUnread(menu.sessionId);
                            })}
                        />
                        <OrbitRow
                            leading={<OrbitIcon name="archive" tone="soft" />}
                            title={t('phone.park')}
                            haptic="refuse"
                            onPress={act(() => { void backgroundPaneSession(menu.sessionId); })}
                        />
                        <OrbitRow
                            leading={<OrbitIcon name="info" tone="soft" />}
                            title={t('phone.openInfo')}
                            onPress={act(() => router.push(`/session/${encodeURIComponent(menu.sessionId)}/info` as any))}
                        />
                    </View>
                ) : null}
            </OrbitSheet>
        </View>
    );
}

function HiddenRows({ rows, open, onToggle, onOpen }: {
    rows: FleetRow[];
    open: boolean;
    onToggle: () => void;
    onOpen: (row: FleetRow) => void;
}) {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    return (
        <View>
            <OrbitPressable
                onPress={onToggle}
                haptic="selection"
                accessibilityRole="button"
                accessibilityLabel={t('phone.hiddenCount', { count: rows.length })}
                style={{ minHeight: o.size.touch, flexDirection: 'row', alignItems: 'center', gap: o.space[2], paddingHorizontal: o.space[3] }}
            >
                <OrbitText variant="label" tone="faint">{t('phone.hiddenCount', { count: rows.length })}</OrbitText>
                <OrbitIcon name={open ? 'chevronDown' : 'chevronRight'} size={o.size.iconSmall} tone="faint" />
            </OrbitPressable>
            {open ? rows.map((row) => (
                <View key={row.leafId} style={{ flexDirection: 'row', alignItems: 'center', paddingRight: o.space[2] }}>
                    <OrbitPressable
                        onPress={() => onOpen(row)}
                        accessibilityRole="button"
                        accessibilityLabel={row.name}
                        style={{ flex: 1, minWidth: 0, minHeight: o.size.rowPhone, flexDirection: 'row', alignItems: 'center', gap: o.space[3], paddingHorizontal: o.space[3] }}
                    >
                        <StatusGlyph state={row.state} />
                        <OrbitText variant="body" weight="semibold" tone="soft" numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>{row.name}</OrbitText>
                    </OrbitPressable>
                    <OrbitButton
                        variant="quiet" size="sm" haptic="confirm"
                        label={t('phone.unhide')}
                        accessibilityLabel={t('fleetRail.unhide', { name: row.name })}
                        onPress={() => usePanesStore.getState().unhideLeaf(row.tabId, row.leafId)}
                    />
                </View>
            )) : null}
        </View>
    );
}
