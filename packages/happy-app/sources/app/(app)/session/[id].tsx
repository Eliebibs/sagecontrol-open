import * as React from 'react';
import { useIsFocused, useNavigationState, useRoute } from '@react-navigation/native';
import { SessionPanes } from '@/panes/SessionPanes';
import { collectLeaves } from '@/panes/paneTree';
import { usePanesStore } from '@/panes/panesStore';
import {
    isDesktopWorkspaceNavigation,
    findActiveWorkspaceRouteKey,
    shouldRenderWorkspaceRoute,
} from '@/navigation/workspace-navigation';
import { registerWorkspaceMount } from '@/navigation/workspace-performance';

const isDesktopWorkspace = isDesktopWorkspaceNavigation();

const ActiveSessionWorkspace = React.memo(({ sessionId }: { sessionId: string }) => {
    React.useEffect(() => registerWorkspaceMount('live-workspace'), []);
    return <SessionPanes id={sessionId} />;
});

export default React.memo(() => {
    const route = useRoute();
    const isFocused = useIsFocused();
    const sessionId = (route.params! as any).id as string;
    const activeWorkspaceSessionId = usePanesStore((state) => {
        const leaves = collectLeaves(state.root).filter((leaf) => !leaf.pending && leaf.sessionId);
        return (leaves.find((leaf) => leaf.id === state.focusedLeafId) ?? leaves[0])?.sessionId ?? null;
    });
    const activeWorkspaceRouteKey = useNavigationState((state) => findActiveWorkspaceRouteKey(
        state.routes,
        activeWorkspaceSessionId,
    ));

    React.useEffect(() => registerWorkspaceMount('route'), []);

    if (!shouldRenderWorkspaceRoute({
        isDesktop: isDesktopWorkspace,
        isFocused,
        routeKey: route.key,
        activeWorkspaceRouteKey,
    })) {
        return null;
    }

    return <ActiveSessionWorkspace sessionId={sessionId} />;
});
