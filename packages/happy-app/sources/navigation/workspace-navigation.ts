import type { Router } from 'expo-router';

import { isBareWorkspacePathname } from './browserNavigation';

export type WorkspaceRouter = Pick<Router, 'navigate' | 'push' | 'replace'>;

export type WorkspaceNavigationEnvironment = Readonly<{
    isDesktop: boolean;
    pathname: string | null;
}>;

export type WorkspaceNavigationOptions = Readonly<{
    nativeMode?: 'navigate' | 'push';
}>;

export type WorkspaceRouteVisibility = Readonly<{
    isDesktop: boolean;
    isFocused: boolean;
    routeKey: string;
    activeWorkspaceRouteKey: string | null;
}>;

export type WorkspaceStackRoute = Readonly<{
    key: string;
    name: string;
    params?: Readonly<object>;
}>;

function routeSessionId(route: WorkspaceStackRoute): string | null {
    if (!route.params || !('id' in route.params)) return null;
    const id = (route.params as { id?: unknown }).id;
    return typeof id === 'string' ? id : null;
}

export function isDesktopWorkspaceNavigation(): boolean {
    return typeof document !== 'undefined' && typeof document.location?.pathname === 'string';
}

export function shouldRenderWorkspaceRoute(input: WorkspaceRouteVisibility): boolean {
    if (!input.isDesktop || input.isFocused) return true;
    return input.routeKey === input.activeWorkspaceRouteKey;
}

export function findActiveWorkspaceRouteKey(
    routes: readonly WorkspaceStackRoute[],
    activeSessionId: string | null,
): string | null {
    if (!activeSessionId) return null;
    for (let index = routes.length - 1; index >= 0; index -= 1) {
        const route = routes[index];
        if (route.name === 'session/[id]' && routeSessionId(route) === activeSessionId) {
            return route.key;
        }
    }
    return null;
}

function currentWorkspaceNavigationEnvironment(): WorkspaceNavigationEnvironment {
    const isDesktop = isDesktopWorkspaceNavigation();
    return {
        isDesktop,
        pathname: isDesktop ? document.location.pathname : null,
    };
}

export function navigateToWorkspaceSession(
    router: WorkspaceRouter,
    sessionId: string,
    environment = currentWorkspaceNavigationEnvironment(),
    options: WorkspaceNavigationOptions = {},
): void {
    const route = `/session/${encodeURIComponent(sessionId)}` as const;
    if (environment.isDesktop && isBareWorkspacePathname(environment.pathname)) {
        router.replace(route);
        return;
    }

    if (!environment.isDesktop && options.nativeMode === 'navigate') {
        router.navigate(route);
        return;
    }

    router.push(route);
}
