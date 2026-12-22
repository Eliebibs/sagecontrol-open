import * as React from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

import {
    Hairline, OrbitField, OrbitIcon, OrbitIconButton, OrbitPopover, OrbitPressable, OrbitText, StatusGlyph,
} from '@/orbit';
import { useRouter } from 'expo-router';
import { closeTabWithConfirm } from '@/panes/confirmClose';
import { routeTargetSessionId, tabLabel, usePanesStore, type Tab } from '@/panes/panesStore';
import { navigateToWorkspaceSession } from '@/navigation/workspace-navigation';
import { t } from '@/text';
import { MenuItem } from './Menu';
import { useSpaceState } from './useAgentState';

function SpacePill({ tab, index, count, active, onOpen }: { tab: Tab; index: number; count: number; active: boolean; onOpen?: (tabId: string) => void }) {
    const { theme } = useUnistyles();
    const c = theme.orbit.colors;
    const s = theme.orbit.space;
    const state = useSpaceState(tab);
    const label = tabLabel(tab, index);
    const switchTab = usePanesStore((st) => st.switchTab);
    const renameTab = usePanesStore((st) => st.renameTab);
    const moveTab = usePanesStore((st) => st.moveTab);
    const anchor = React.useRef<View>(null);
    const [menu, setMenu] = React.useState(false);
    const [editing, setEditing] = React.useState(false);
    const [draft, setDraft] = React.useState(label);
    const lastPress = React.useRef(0);

    React.useEffect(() => {
        if (Platform.OS !== 'web') return;
        const el = anchor.current as unknown as HTMLElement | null;
        if (!el?.addEventListener) return;
        const onContext = (e: Event) => { e.preventDefault(); setMenu(true); };
        el.addEventListener('contextmenu', onContext);
        return () => el.removeEventListener('contextmenu', onContext);
    }, []);

    const startRename = React.useCallback(() => {
        setMenu(false);
        setDraft(label);
        setEditing(true);
    }, [label]);
    const commit = React.useCallback(() => {
        const name = draft.trim();
        if (name && name !== label) renameTab(tab.id, name);
        setEditing(false);
    }, [draft, label, renameTab, tab.id]);

    React.useEffect(() => {
        if (!editing || Platform.OS !== 'web' || typeof document === 'undefined') return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setEditing(false); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [editing]);

    const onPress = () => {
        const now = Date.now();
        if (active && now - lastPress.current < 350) {
            lastPress.current = 0;
            startRename();
            return;
        }
        lastPress.current = now;
        if (onOpen) { onOpen(tab.id); return; }
        if (!active) switchTab(tab.id);
    };

    if (editing) {
        return (
            <View style={{ width: 200, flexDirection: 'row', alignItems: 'center', gap: s[1] }}>
                <View style={{ flex: 1 }}>
                    <OrbitField
                        value={draft}
                        onChangeText={setDraft}
                        onSubmitEditing={commit}
                        placeholder={t('stage.space.rename')}
                        autoFocus
                    />
                </View>
                <OrbitIconButton icon="check" size="sm" tone="core" accessibilityLabel={t('common.save')} onPress={commit} />
            </View>
        );
    }

    return (
        <View ref={anchor} collapsable={false}>
            <OrbitPressable
                onPress={onPress}
                onLongPress={() => setMenu(true)}
                haptic="selection"
                hover={!active}
                hoverColor={c.raised}
                accessibilityLabel={label}
                style={{
                    height: 28,
                    maxWidth: 220,
                    paddingHorizontal: s[3],
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: s[2],
                    borderRadius: theme.orbit.radius.control,
                    backgroundColor: active ? c.raisedHigh : 'transparent',
                }}
            >
                <StatusGlyph state={state} />
                <OrbitText variant="label" weight={active ? 'semibold' : 'regular'} tone={active ? 'ink' : 'soft'} numberOfLines={1}>{label}</OrbitText>
            </OrbitPressable>
            <OrbitPopover anchor={anchor} visible={menu} onClose={() => setMenu(false)} placement="bottom-start">
                <MenuItem icon="rename" label={t('stage.space.rename')} onPress={startRename} />
                {index > 0 ? (
                    <MenuItem icon="back" label={t('stage.space.moveLeft')} onPress={() => { setMenu(false); moveTab(tab.id, index - 1); }} />
                ) : null}
                {index < count - 1 ? (
                    <MenuItem icon="forward" label={t('stage.space.moveRight')} onPress={() => { setMenu(false); moveTab(tab.id, index + 1); }} />
                ) : null}
                <MenuItem icon="close" tone="danger" label={t('stage.space.close')} onPress={() => { setMenu(false); closeTabWithConfirm(tab.id); }} />
            </OrbitPopover>
        </View>
    );
}

export const SPACE_STRIP_HEIGHT = 36;

export function SpaceStrip({ grid = false }: { grid?: boolean }) {
    const { theme } = useUnistyles();
    const tabs = usePanesStore((s) => s.tabs);
    const activeTabId = usePanesStore((s) => s.activeTabId);
    const router = useRouter();
    const openFromGrid = React.useCallback((tabId: string) => {
        usePanesStore.getState().switchTab(tabId);
        const target = routeTargetSessionId();
        if (target) navigateToWorkspaceSession(router, target, undefined, { nativeMode: 'navigate' });
        else router.navigate('/');
    }, [router]);
    if (tabs.length < 2) return null;
    return (
        <View>
            <View
                style={{
                    height: SPACE_STRIP_HEIGHT,
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: theme.orbit.space[2],
                    gap: theme.orbit.space[1],
                }}
            >
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ alignItems: 'center', gap: theme.orbit.space[1] }}>
                    {tabs.map((tab) => (
                        <SpacePill key={tab.id} tab={tab} index={tabs.indexOf(tab)} count={tabs.length} active={!grid && tab.id === activeTabId} onOpen={grid ? openFromGrid : undefined} />
                    ))}
                </ScrollView>
                <OrbitIconButton icon="plus" size="sm" accessibilityLabel={t('stage.space.new')} onPress={() => router.navigate('/new')} />
            </View>
            <Hairline />
        </View>
    );
}
