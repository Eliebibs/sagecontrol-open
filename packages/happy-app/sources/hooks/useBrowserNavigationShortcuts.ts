import { useModal } from '@/modal';
import { useOverlayNav } from '@/-session/sessionOverlayNav';
import {
    canRouteForward,
    canUseRouteBack,
    getNavigatorCanGoBack,
    getKeyboardNavigationDirection,
    getMouseNavigationDirection,
} from '@/navigation/browserNavigation';
import { useBrowserNavigationStore } from '@/navigation/browserNavigationStore';
import { storage } from '@/sync/storage';
import { useGlobalSearchParams, usePathname, useRouter } from 'expo-router';
import * as React from 'react';
import { Platform } from 'react-native';
import { collectLeaves } from '@/panes/paneTree';
import { openSessionIds, tabIdForSession, usePanesStore } from '@/panes/panesStore';

type AppRouter = ReturnType<typeof useRouter>;

export function runRouteBack(router: AppRouter): boolean {
    const nav = useBrowserNavigationStore.getState();
    if (!nav.routeHistory || !canUseRouteBack(nav.routeHistory, getNavigatorCanGoBack(router))) {
        return false;
    }
    nav.markRouteBack();
    router.back();
    return true;
}

export function runRouteForward(): boolean {
    const nav = useBrowserNavigationStore.getState();
    if (!nav.routeHistory || !canRouteForward(nav.routeHistory)) {
        return false;
    }
    if (Platform.OS !== 'web' || typeof window === 'undefined') {
        return false;
    }
    nav.markRouteForward();
    window.history.forward();
    return true;
}

const SESSION_ROUTE = /^\/session\/([^/?#]+)/;

function routeSessionId(route: string): string | null {
    const match = SESSION_ROUTE.exec(route);
    if (!match) return null;
    try {
        return decodeURIComponent(match[1]);
    } catch {
        return match[1];
    }
}

function activeTabSessionId(): string | null {
    const { root, focusedLeafId } = usePanesStore.getState();
    const leaves = collectLeaves(root);
    return (leaves.find((l) => l.id === focusedLeafId) ?? leaves[0])?.sessionId ?? null;
}

function reconcilePanesWithRoute(router: AppRouter, route: string, viaHistory: boolean) {
    const sessionId = routeSessionId(route);
    if (!sessionId) return;

    if (!viaHistory) return;

    if (tabIdForSession(sessionId)) {
        if (openSessionIds().includes(sessionId)) return;
        usePanesStore.getState().openSession(sessionId);
        return;
    }

    const active = activeTabSessionId();
    if (!active || active === sessionId) return;
    router.replace(`/session/${encodeURIComponent(active)}`);
}

function arrivedViaHistory(route: string): boolean {
    const { routeHistory, pendingRouteDirection } = useBrowserNavigationStore.getState();
    if (!routeHistory || !pendingRouteDirection) return false;
    const step = pendingRouteDirection === 'back' ? -1 : 1;
    return routeHistory.stack[routeHistory.cursor + step] === route;
}

function exitZenMode(): boolean {
    const state = storage.getState();
    if (!state.localSettings.zenMode) {
        return false;
    }
    state.applyLocalSettings({ zenMode: false });
    return true;
}

export function useBrowserNavigationShortcuts() {
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useGlobalSearchParams();
    const { dismissTopModal } = useModal();
    const syncRoutePathname = useBrowserNavigationStore((state) => state.syncRoutePathname);
    const mouseNavigationHandledRef = React.useRef(false);
    const routeKey = React.useMemo(() => {
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
            return `${window.location.pathname}${window.location.search}`;
        }
        return pathname;
    }, [pathname, searchParams]);

    React.useEffect(() => {
        const viaHistory = arrivedViaHistory(routeKey);
        reconcilePanesWithRoute(router, routeKey, viaHistory);
        syncRoutePathname(routeKey);
    }, [routeKey, syncRoutePathname, router]);

    const runBack = React.useCallback((options: { exitZen: boolean; routeBack?: boolean }) => {
        if (dismissTopModal()) return true;
        if (options.exitZen && exitZenMode()) return true;
        if (useOverlayNav.getState().back()) return true;
        if (options.routeBack === false) return false;
        return runRouteBack(router);
    }, [dismissTopModal, router]);

    React.useEffect(() => {
        if (Platform.OS !== 'web' || typeof window === 'undefined') {
            return;
        }

        const onKeyDown = (event: KeyboardEvent) => {
            if (getKeyboardNavigationDirection(event) !== 'back') {
                return;
            }
            if (runBack({ exitZen: true, routeBack: false })) {
                event.preventDefault();
                event.stopPropagation();
            }
        };

        const onMouseUp = (event: MouseEvent) => {
            const direction = getMouseNavigationDirection(event);
            if (!direction) {
                return;
            }

            const handled = direction === 'back'
                ? runBack({ exitZen: false })
                : runRouteForward();
            if (handled) {
                mouseNavigationHandledRef.current = true;
                event.preventDefault();
                event.stopPropagation();
            } else {
                mouseNavigationHandledRef.current = false;
            }
        };

        const onAuxClick = (event: MouseEvent) => {
            if (getMouseNavigationDirection(event) && mouseNavigationHandledRef.current) {
                mouseNavigationHandledRef.current = false;
                event.preventDefault();
                event.stopPropagation();
            }
        };

        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('mouseup', onMouseUp, true);
        window.addEventListener('auxclick', onAuxClick, true);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('mouseup', onMouseUp, true);
            window.removeEventListener('auxclick', onAuxClick, true);
        };
    }, [runBack]);
}

export function BrowserNavigationShortcuts() {
    useBrowserNavigationShortcuts();
    return null;
}
