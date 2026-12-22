import { Dimensions, Platform } from 'react-native';

import { calculateDeviceDimensions, determineDeviceType } from '@/utils/deviceCalculations';
import {
    navigateToWorkspaceSession,
    type WorkspaceNavigationEnvironment,
    type WorkspaceRouter,
} from '@/navigation/workspace-navigation';

import { collectLeaves, isBrowserLeaf } from './paneTree';
import { usePanesStore } from './panesStore';

export interface PaneNavigationOptions {
    deviceType?: 'phone' | 'tablet';
    environment?: WorkspaceNavigationEnvironment;
    nativeMode?: 'navigate' | 'push';
}

function currentPaneDeviceType(): 'phone' | 'tablet' {
    const { width, height } = Dimensions.get('window');
    const { diagonalInches } = calculateDeviceDimensions({
        widthPoints: width, heightPoints: height,
        pointsPerInch: Platform.OS === 'ios' ? 163 : 160,
    });
    return determineDeviceType({
        diagonalInches, platform: Platform.OS,
        isPad: Platform.OS === 'ios' ? Platform.isPad : false,
    });
}

export function navigateToWorkspacePane(
    router: WorkspaceRouter,
    tabId: string,
    leafId?: string,
    options: PaneNavigationOptions = {},
): boolean {
    const store = usePanesStore.getState();
    const tab = store.tabs.find((candidate) => candidate.id === tabId);
    if (!tab) return false;
    const leaves = collectLeaves(tab.root);
    const leaf = leafId
        ? leaves.find((candidate) => candidate.id === leafId)
        : leaves.find((candidate) => candidate.id === tab.focusedLeafId) ?? leaves[0];
    if (leafId && !leaf) return false;
    if (leaf && isBrowserLeaf(leaf) && !leaf.machineId) return false;

    if (store.activeTabId !== tabId) store.switchTab(tabId);
    if (leaf) usePanesStore.getState().focusLeaf(leaf.id);

    const session = leaf?.sessionId && !leaf.pending
        ? leaf.sessionId
        : leaves.find((candidate) => candidate.sessionId && !candidate.pending)?.sessionId;
    if (leaf && isBrowserLeaf(leaf) && ((options.deviceType ?? currentPaneDeviceType()) === 'phone' || !session)) {
        router.navigate({ pathname: '/browser/[tabId]', params: { tabId, machineId: leaf.machineId! } });
    } else if (session) {
        navigateToWorkspaceSession(router, session, options.environment, { nativeMode: options.nativeMode });
    }
    return true;
}
