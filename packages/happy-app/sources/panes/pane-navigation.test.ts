import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
    Dimensions: { get: vi.fn(() => ({ width: 1920, height: 1080, scale: 1, fontScale: 1 })) },
    Platform: { OS: 'web' },
}));
vi.mock('@/sync/storage', () => ({ storage: { getState: () => ({ sessions: {} }) } }));
vi.mock('@/panes/panePersistence', () => ({
    loadPaneLayout: () => null, savePaneLayout: () => {}, hasRunOnce: () => true, markRunOnce: () => {},
}));
vi.mock('@/sync/ops', () => ({ sessionKill: vi.fn(async () => ({ success: true })) }));

import { type WorkspaceRouter } from '@/navigation/workspace-navigation';
import { Dimensions } from 'react-native';
import { collectLeaves, isBrowserLeaf } from './paneTree';
import { navigateToWorkspacePane } from './pane-navigation';
import { usePanesStore } from './panesStore';

const desktop = { isDesktop: true, pathname: '/session/other' };
const phone = { isDesktop: false, pathname: null };
let router: WorkspaceRouter;

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(Dimensions.get).mockReturnValue({ width: 1920, height: 1080, scale: 1, fontScale: 1 });
    usePanesStore.getState().reset();
    router = { navigate: vi.fn(), push: vi.fn(), replace: vi.fn() };
});

function browserTab(withAgent: boolean) {
    if (withAgent) usePanesStore.getState().openSession('agent');
    const leafId = usePanesStore.getState().addBrowserPane('host')!;
    const tabId = usePanesStore.getState().activeTabId!;
    return { tabId, leafId };
}

describe('navigateToWorkspacePane', () => {
    it('uses the phone route for a narrow desktop window, not the physical screen', () => {
        const { tabId, leafId } = browserTab(true);
        vi.mocked(Dimensions.get).mockImplementation((name) => name === 'window'
            ? { width: 700, height: 600, scale: 1, fontScale: 1 }
            : { width: 1920, height: 1080, scale: 1, fontScale: 1 });

        navigateToWorkspacePane(router, tabId, leafId, { environment: desktop });

        expect(Dimensions.get).toHaveBeenCalledWith('window');
        expect(router.navigate).toHaveBeenCalledWith({ pathname: '/browser/[tabId]', params: { tabId, machineId: 'host' } });
        expect(router.replace).not.toHaveBeenCalled();
    });

    it('keeps a wide desktop window on its shared split workspace', () => {
        const { tabId, leafId } = browserTab(true);

        navigateToWorkspacePane(router, tabId, leafId, { environment: desktop });

        expect(Dimensions.get).toHaveBeenCalledWith('window');
        expect(router.replace).toHaveBeenCalledWith('/session/agent');
        expect(router.navigate).not.toHaveBeenCalled();
    });

    it('reopens a browser-only tab from another workspace without an empty session route', () => {
        const { tabId, leafId } = browserTab(false);
        usePanesStore.getState().openSession('other');

        expect(navigateToWorkspacePane(router, tabId, undefined, { deviceType: 'tablet', environment: desktop })).toBe(true);

        expect(usePanesStore.getState()).toMatchObject({ activeTabId: tabId, focusedLeafId: leafId });
        expect(router.navigate).toHaveBeenCalledWith({ pathname: '/browser/[tabId]', params: { tabId, machineId: 'host' } });
        expect(router.push).not.toHaveBeenCalled();
        expect(router.replace).not.toHaveBeenCalled();
    });

    it('opens the selected browser leaf on phones even with a sibling agent', () => {
        const { tabId, leafId } = browserTab(true);

        navigateToWorkspacePane(router, tabId, leafId, { deviceType: 'phone', environment: phone });

        expect(router.navigate).toHaveBeenCalledWith({ pathname: '/browser/[tabId]', params: { tabId, machineId: 'host' } });
        expect(router.push).not.toHaveBeenCalled();
    });

    it('reveals a desktop browser split through a real sibling session', () => {
        const { tabId, leafId } = browserTab(true);
        usePanesStore.getState().openSession('other');

        navigateToWorkspacePane(router, tabId, leafId, { deviceType: 'tablet', environment: desktop });

        expect(router.replace).toHaveBeenCalledWith('/session/agent');
        expect(usePanesStore.getState()).toMatchObject({ activeTabId: tabId, focusedLeafId: leafId });
        expect(router.navigate).not.toHaveBeenCalled();
    });

    it('leaves a standalone browser screen when a different browser leaf is selected', () => {
        const first = browserTab(false);
        usePanesStore.getState().openSession('agent');
        const second = browserTab(true);

        navigateToWorkspacePane(router, second.tabId, second.leafId, {
            deviceType: 'tablet', environment: { isDesktop: true, pathname: `/browser/${first.tabId}` },
        });

        expect(router.push).toHaveBeenCalledWith('/session/agent');
    });

    it('keeps ordinary phone session selection on the native stack', () => {
        const { tabId } = browserTab(true);
        const agent = collectLeaves(usePanesStore.getState().root).find((leaf) => !isBrowserLeaf(leaf))!;

        navigateToWorkspacePane(router, tabId, agent.id, { deviceType: 'phone', environment: phone });

        expect(router.push).toHaveBeenCalledWith('/session/agent');
        expect(usePanesStore.getState().focusedLeafId).toBe(agent.id);
    });

    it('ignores a stale selection without moving the active workspace', () => {
        const { tabId } = browserTab(false);
        usePanesStore.getState().openSession('other');
        const activeTabId = usePanesStore.getState().activeTabId;

        expect(navigateToWorkspacePane(router, tabId, 'removed')).toBe(false);
        expect(usePanesStore.getState().activeTabId).toBe(activeTabId);
        expect(router.navigate).not.toHaveBeenCalled();
    });
});
