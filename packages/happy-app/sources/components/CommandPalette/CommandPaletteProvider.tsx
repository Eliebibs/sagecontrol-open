import React, { useCallback, useMemo } from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { Modal } from '@/modal';
import { CommandPalette } from './CommandPalette';
import { useGlobalKeyboard } from '@/hooks/useGlobalKeyboard';
import { useAuth } from '@/auth/AuthContext';
import { useLocalSettingMutable } from '@/sync/storage';
import { ShortcutHintsProvider } from '@/components/ShortcutHints';
import { getPreferredShortcutModifier } from '@/keyboard/shortcuts';
import { isTauri } from '@/utils/isTauri';
import { usePanesStore } from '@/panes/panesStore';
import { collectLeaves } from '@/panes/paneTree';
import { splitWithNewSession } from '@/panes/splitWithNewSession';
import { closeFocusedPaneAndStopSession } from '@/panes/closePane';
import { navigateToWorkspacePane } from '@/panes/pane-navigation';
import { jumpToNextDecision, stopFocusedAgent } from './commandActions';
import { toggleInspector } from './inspectorState';

const EMPTY_SESSION_IDS: readonly string[] = [];

export function CommandPaletteProvider({ children }: { children: React.ReactNode }) {
    const router = useRouter();
    const { logout, isAuthenticated } = useAuth();
    const preferredModifier = useMemo(() => getPreferredShortcutModifier(
        typeof navigator === 'undefined' ? undefined : navigator
    ), []);
    const browserSafeShortcuts = useMemo(() => Platform.OS === 'web' && !isTauri(), []);
    const paneTabs = usePanesStore((s) => s.tabs);

    const showCommandPalette = useCallback(() => {
        if (Platform.OS !== 'web' || !isAuthenticated) return;
        Modal.show({
            component: CommandPalette,
            props: { logout, modifier: preferredModifier, browserSafe: browserSafeShortcuts },
        } as any);
    }, [isAuthenticated, logout, preferredModifier, browserSafeShortcuts]);

    const openNewSession = useCallback(() => { router.navigate('/new'); }, [router]);
    const openSettings = useCallback(() => { router.push('/settings'); }, [router]);

    const openRecentSession = useCallback((index: number) => {
        const tab = usePanesStore.getState().tabs[index];
        return tab ? navigateToWorkspacePane(router, tab.id) : false;
    }, [router]);

    const splitPane = useCallback(() => { void splitWithNewSession('row'); }, []);
    const splitPaneVertical = useCallback(() => { void splitWithNewSession('column'); }, []);
    const closePane = useCallback(() => closeFocusedPaneAndStopSession(), []);

    const [sidebarCollapsed, setSidebarCollapsed] = useLocalSettingMutable('sidebarCollapsed');
    const toggleSidebar = useCallback(() => { setSidebarCollapsed(!sidebarCollapsed); }, [sidebarCollapsed, setSidebarCollapsed]);

    const nextDecision = useCallback(() => { jumpToNextDecision(); }, []);
    const stopAgent = useCallback(() => { void stopFocusedAgent(); }, []);

    const tabShortcutSessionIds = useMemo(
        () => paneTabs
            .map((tab) => {
                const leaves = collectLeaves(tab.root);
                return (leaves.find((l) => l.id === tab.focusedLeafId) ?? leaves[0])?.sessionId;
            })
            .filter((id): id is string => Boolean(id)),
        [paneTabs],
    );

    const visibleModifier = useGlobalKeyboard(
        {
            commandPalette: isAuthenticated ? showCommandPalette : undefined,
            newSession: isAuthenticated ? openNewSession : undefined,
            settings: isAuthenticated ? openSettings : undefined,
            recentSession: isAuthenticated ? openRecentSession : undefined,
            splitPane: isAuthenticated ? splitPane : undefined,
            splitPaneVertical: isAuthenticated ? splitPaneVertical : undefined,
            closePane: isAuthenticated ? closePane : undefined,
            toggleSidebar: isAuthenticated ? toggleSidebar : undefined,
            toggleInspector: isAuthenticated ? () => toggleInspector() : undefined,
            stopAgent: isAuthenticated ? stopAgent : undefined,
            nextDecision: isAuthenticated ? nextDecision : undefined,
        },
        browserSafeShortcuts,
    );

    return (
        <ShortcutHintsProvider
            modifier={isAuthenticated ? visibleModifier : null}
            commandPaletteEnabled={isAuthenticated}
            recentSessionIds={isAuthenticated ? tabShortcutSessionIds : EMPTY_SESSION_IDS}
            browserSafeShortcuts={browserSafeShortcuts}
        >
            {children}
        </ShortcutHintsProvider>
    );
}
