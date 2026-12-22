import { describe, expect, it, vi } from 'vitest';

import {
    navigateToWorkspaceSession,
    findActiveWorkspaceRouteKey,
    shouldRenderWorkspaceRoute,
    type WorkspaceRouter,
} from './workspace-navigation';

function createRouter(): WorkspaceRouter {
    return {
        navigate: vi.fn(),
        push: vi.fn(),
        replace: vi.fn(),
    };
}

describe('navigateToWorkspaceSession', () => {
    it('keeps 100 desktop workspace switches on one route surface', () => {
        const router = createRouter();
        let pathname = '/session/initial';

        for (let index = 0; index < 100; index += 1) {
            navigateToWorkspaceSession(router, `session ${index}`, {
                isDesktop: true,
                pathname,
            });
            pathname = `/session/session%20${index}`;
        }

        expect(router.replace).toHaveBeenCalledTimes(100);
        expect(router.replace).toHaveBeenLastCalledWith('/session/session%2099');
        expect(router.push).not.toHaveBeenCalled();
    });

    it('preserves native phone stack navigation', () => {
        const router = createRouter();

        navigateToWorkspaceSession(router, 'phone-session', {
            isDesktop: false,
            pathname: '/session/current',
        });

        expect(router.push).toHaveBeenCalledWith('/session/phone-session');
        expect(router.replace).not.toHaveBeenCalled();
    });

    it('preserves native navigate semantics for programmatic workspace reveals', () => {
        const router = createRouter();

        navigateToWorkspaceSession(router, 'revealed-session', {
            isDesktop: false,
            pathname: null,
        }, { nativeMode: 'navigate' });

        expect(router.navigate).toHaveBeenCalledWith('/session/revealed-session');
        expect(router.push).not.toHaveBeenCalled();
    });

    it('encodes the complete session id', () => {
        const router = createRouter();

        navigateToWorkspaceSession(router, 'folder/name ?#', {
            isDesktop: true,
            pathname: '/session/current',
        });

        expect(router.replace).toHaveBeenCalledWith('/session/folder%2Fname%20%3F%23');
    });

    it('pushes from detail and home routes so Back keeps its destination', () => {
        const detailRouter = createRouter();
        const homeRouter = createRouter();

        navigateToWorkspaceSession(detailRouter, 'from-detail', {
            isDesktop: true,
            pathname: '/session/current/info',
        });
        navigateToWorkspaceSession(homeRouter, 'from-home', {
            isDesktop: true,
            pathname: '/',
        });

        expect(detailRouter.push).toHaveBeenCalledWith('/session/from-detail');
        expect(detailRouter.replace).not.toHaveBeenCalled();
        expect(homeRouter.push).toHaveBeenCalledWith('/session/from-home');
        expect(homeRouter.replace).not.toHaveBeenCalled();
    });

    it('keeps only the active workspace alive underneath desktop detail routes', () => {
        expect(shouldRenderWorkspaceRoute({
            isDesktop: true,
            isFocused: false,
            routeKey: 'workspace-newest',
            activeWorkspaceRouteKey: 'workspace-newest',
        })).toBe(true);
        expect(shouldRenderWorkspaceRoute({
            isDesktop: true,
            isFocused: false,
            routeKey: 'workspace-stale',
            activeWorkspaceRouteKey: 'workspace-newest',
        })).toBe(false);
    });

    it('preserves native stack screens regardless of desktop pane state', () => {
        expect(shouldRenderWorkspaceRoute({
            isDesktop: false,
            isFocused: false,
            routeKey: 'phone-history',
            activeWorkspaceRouteKey: 'another-session',
        })).toBe(true);
    });

    it('selects only the newest duplicate route for the active session', () => {
        const routes = [
            { key: 'workspace-old', name: 'session/[id]', params: { id: 'same' } },
            { key: 'settings', name: 'settings/index' },
            { key: 'workspace-new', name: 'session/[id]', params: { id: 'same' } },
            { key: 'info', name: 'session/[id]/info', params: { id: 'same' } },
        ];

        expect(findActiveWorkspaceRouteKey(routes, 'same')).toBe('workspace-new');
        expect(findActiveWorkspaceRouteKey(routes, 'missing')).toBeNull();
    });
});
