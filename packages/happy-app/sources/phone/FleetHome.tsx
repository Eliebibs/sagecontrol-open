import * as React from 'react';
import { AppState, Keyboard, Platform, RefreshControl, ScrollView, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUnistyles } from 'react-native-unistyles';

import { Glass, haptic, OrbitButton, OrbitField, OrbitIconButton, OrbitSheet, OrbitText, SkeletonFleet } from '@/orbit';
import { archiveSessionNow } from '@/hooks/useSessionQuickActions';
import { Modal } from '@/modal';
import { usePanesStore } from '@/panes/panesStore';
import { useHydration } from '@/sync/hydration';
import { useSocketStatus } from '@/sync/storage';
import { sync } from '@/sync/sync';
import { startAgentsSync } from '@/agents/agentsSync';
import { startLayoutSync } from '@/panes/layoutSync';
import { t } from '@/text';
import { ParkedSection } from './ParkedSection';
import { WorkspacesBlock } from './WorkspacesBlock';
import { AgentList } from './AgentList';
import { PHONE_TAB_BAR_LIFT, usePhoneTabBarInset } from './PhoneTabBar';
import { allSelected, initialSelectState, selectReducer } from './selectMode';
import type { FleetRow } from './fleetList';
import { SearchResults } from './SearchResults';
import { UpdateRow } from './UpdateRow';
import { useHeldRows, usePhoneFleet } from './usePhoneFleet';

export function FleetHome({ bottomInset, onSelectingChange }: { bottomInset: number; onSelectingChange?: (selecting: boolean) => void }) {
    const { theme } = useUnistyles();
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const s = theme.orbit.space;
    const { status } = useSocketStatus();
    const hydration = useHydration();
    const fleet = usePhoneFleet();
    const [epoch, setEpoch] = React.useState(0);
    const resort = React.useCallback(() => setEpoch((e) => e + 1), []);
    const rows = useHeldRows(fleet.rows, epoch);
    const touched = React.useRef(false);
    useFocusEffect(resort);
    React.useEffect(() => {
        const sub = AppState.addEventListener('change', (state) => { if (state === 'active') resort(); });
        return () => sub.remove();
    }, [resort]);
    const wasLive = React.useRef(hydration === 'live');
    React.useEffect(() => {
        if (hydration !== 'live' || wasLive.current) return;
        wasLive.current = true;
        if (!touched.current) resort();
    }, [hydration, resort]);
    const [query, setQuery] = React.useState('');
    const [refreshing, setRefreshing] = React.useState(false);
    const [sel, dispatch] = React.useReducer(selectReducer, initialSelectState);
    const [pendingDelete, setPendingDelete] = React.useState<FleetRow[] | null>(null);
    const [running, setRunning] = React.useState<{ ids: string[]; done: number } | null>(null);
    const barBottom = usePhoneTabBarInset() + PHONE_TAB_BAR_LIFT;

    const allIds = React.useMemo(() => rows.map((r) => r.sessionId), [rows]);
    React.useEffect(() => { dispatch({ type: 'prune', ids: allIds }); }, [allIds]);
    React.useEffect(() => { onSelectingChange?.(sel.active); }, [sel.active, onSelectingChange]);
    React.useEffect(() => () => onSelectingChange?.(false), [onSelectingChange]);
    React.useEffect(() => {
        if (Platform.OS !== 'web' || !sel.active) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') dispatch({ type: 'exit' }); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [sel.active]);

    const rowsById = React.useMemo(() => new Map(rows.map((r) => [r.sessionId, r] as const)), [rows]);

    const runDelete = async (rows: FleetRow[]) => {
        const ids = rows.map((r) => r.sessionId);
        setPendingDelete(null);
        setRunning({ ids, done: 0 });
        const failed: string[] = [];
        for (let i = 0; i < rows.length; i++) {
            try {
                await archiveSessionNow(rows[i].sessionId);
                usePanesStore.getState().detachSessionPane(rows[i].sessionId);
            } catch {
                failed.push(rows[i].name);
            }
            setRunning({ ids, done: i + 1 });
        }
        setRunning(null);
        if (rows.length > 1) haptic('refuse');
        dispatch({ type: 'exit' });
        if (failed.length) Modal.alert(t('common.error'), failed.join(', '));
    };
    const pendingRows = pendingDelete ?? [];
    const awaitingDelete = React.useMemo(() => [...pendingRows.map((r) => r.sessionId), ...(running?.ids ?? [])], [pendingRows, running]);
    const selectedRows = sel.selected.map((id) => rowsById.get(id)).filter((r): r is FleetRow => !!r);

    React.useEffect(() => { startAgentsSync(); startLayoutSync(); }, []);

    const onRefresh = React.useCallback(async () => {
        haptic('threshold');
        setRefreshing(true);
        try { await sync.refreshFleet(); } finally { setRefreshing(false); resort(); }
    }, [resort]);
    const onToggleSelect = React.useCallback((id: string) => dispatch({ type: 'toggle', id }), []);
    const onRequestDelete = React.useCallback((r: FleetRow[]) => setPendingDelete(r), []);

    const connection = status === 'connected' ? null : status === 'connecting' ? t('home.connecting') : t('home.offline');
    const hasQuery = query.trim().length > 0;
    const empty = rows.length === 0 && fleet.hidden.length === 0;

    return (
        <View style={{ flex: 1 }}>
        <View style={{ paddingTop: insets.top + s[2], paddingHorizontal: s[4], paddingBottom: s[2], gap: s[2] }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: s[2], minHeight: theme.orbit.size.touch }}>
                <OrbitText variant="title" weight="semibold">{t('phone.fleetTitle')}</OrbitText>
                {connection ? <OrbitText variant="label" tone="faint">{connection}</OrbitText> : null}
                <View style={{ flex: 1 }} />
                {sel.active ? (
                    <OrbitButton
                        variant="quiet" size="md" haptic="selection"
                        label={allSelected(sel, allIds) ? t('phone.deselectAll') : t('phone.selectAll')}
                        onPress={() => dispatch(allSelected(sel, allIds) ? { type: 'clear' } : { type: 'selectAll', ids: allIds })}
                    />
                ) : (
                    <>
                        {rows.length > 0 && !hasQuery ? <OrbitButton variant="quiet" size="md" label={t('phone.select')} onPress={() => dispatch({ type: 'enter' })} /> : null}
                        <OrbitIconButton icon="plus" accessibilityLabel={t('phone.newAgent')} onPress={() => router.navigate('/new')} />
                    </>
                )}
            </View>
            <View pointerEvents={sel.active ? 'none' : 'auto'} style={{ flexDirection: 'row', alignItems: 'center', gap: s[1], opacity: sel.active ? theme.orbit.motion.disabledDim : 1 }}>
                <View style={{ flex: 1 }}>
                    <OrbitField leading="search" placeholder={t('phone.searchPlaceholder')} value={query} onChangeText={setQuery} />
                </View>
                {hasQuery ? <OrbitIconButton icon="close" accessibilityLabel={t('phone.closeSearch')} onPress={() => setQuery('')} /> : null}
            </View>
        </View>
        <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingTop: s[2], paddingHorizontal: s[4], paddingBottom: bottomInset + s[4], gap: s[4] }}
            keyboardShouldPersistTaps="handled"
            contentInsetAdjustmentBehavior="never"
            automaticallyAdjustContentInsets={false}
            showsVerticalScrollIndicator={false}
            onScrollBeginDrag={() => { touched.current = true; Keyboard.dismiss(); }}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.orbit.colors.inkSoft} />}
        >
            {hasQuery && !sel.active ? (
                <SearchResults query={query} rows={rows} hidden={fleet.hidden} cardBySession={fleet.cardBySession} />
            ) : (
                <>
                    <UpdateRow />
                    {sel.active ? null : <WorkspacesBlock />}
                    {hydration === 'cold' ? (
                        <SkeletonFleet label={t('fleetRail.loadingFleet')} />
                    ) : empty ? (
                        <View style={{ alignItems: 'flex-start', gap: s[3], paddingVertical: s[4] }}>
                            <OrbitText variant="body" tone="soft">{t('phone.emptyFleet')}</OrbitText>
                            <OrbitButton variant="primary" size="lg" label={t('phone.newAgent')} haptic="selection" onPress={() => router.navigate('/new')} />
                        </View>
                    ) : <AgentList
                            rows={rows}
                            hidden={fleet.hidden}
                            selection={{ active: sel.active, selected: sel.selected, onToggle: onToggleSelect }}
                            awaitingDelete={awaitingDelete}
                            onRequestDelete={onRequestDelete}
                        />}
                    <View>
                        <ParkedSection />
                    </View>
                </>
            )}
        </ScrollView>

        {sel.active ? (
            <View pointerEvents="box-none" style={{ position: 'absolute', left: s[4], right: s[4], bottom: barBottom }}>
                <Glass radius="float" strong>
                    <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', gap: s[2], paddingHorizontal: s[2] }}>
                        {running ? (
                            <OrbitText variant="body" tone="soft" style={{ flex: 1, textAlign: 'center' }}>
                                {t('phone.deletingProgress', { done: Math.min(running.done + 1, running.ids.length), total: running.ids.length })}
                            </OrbitText>
                        ) : (
                            <>
                                <View style={{ flex: 1 }}>
                                    <OrbitButton variant="secondary" size="lg" label={t('common.cancel')} onPress={() => dispatch({ type: 'exit' })} />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <OrbitButton
                                        variant="danger" size="lg" haptic={false}
                                        label={t('phone.deleteCount', { count: selectedRows.length })}
                                        disabled={selectedRows.length === 0}
                                        onPress={() => setPendingDelete(selectedRows)}
                                    />
                                </View>
                            </>
                        )}
                    </View>
                </Glass>
            </View>
        ) : null}

        <OrbitSheet
            visible={pendingRows.length > 0}
            onClose={() => setPendingDelete(null)}
            title={pendingRows.length === 1 ? t('phone.deleteTitle', { name: pendingRows[0].name }) : t('phone.deleteManyTitle', { count: pendingRows.length })}
        >
            <OrbitText variant="body" tone="soft">{pendingRows.length === 1 ? t('phone.deleteMessage') : t('phone.deleteManyMessage')}</OrbitText>
            <View style={{ flexDirection: 'row', gap: s[2], marginTop: s[1] }}>
                <View style={{ flex: 1 }}>
                    <OrbitButton variant="secondary" size="lg" label={t('common.cancel')} onPress={() => setPendingDelete(null)} />
                </View>
                <View style={{ flex: 1 }}>
                    <OrbitButton
                        variant="danger" size="lg" label={t('phone.delete')}
                        haptic={pendingRows.length > 1 ? false : 'refuse'}
                        onPress={() => { void runDelete(pendingRows); }}
                    />
                </View>
            </View>
        </OrbitSheet>
        </View>
    );
}
