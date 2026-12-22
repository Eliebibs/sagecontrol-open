export type WorkspacePerformanceSnapshot = Readonly<{
    mountedSessionRoutes: number;
    liveWorkspaces: number;
    mountedSessionViews: number;
    mountedChatLists: number;
    sessionViewRenders: number;
    chatListRenders: number;
    peakMountedSessionRoutes: number;
    peakLiveWorkspaces: number;
    peakMountedSessionViews: number;
    peakMountedChatLists: number;
}>;

type WorkspaceMountKind = 'route' | 'live-workspace';
export type WorkspaceViewKind = 'session-view' | 'chat-list';

const counters = {
    mountedSessionRoutes: 0,
    liveWorkspaces: 0,
    mountedSessionViews: 0,
    mountedChatLists: 0,
    sessionViewRenders: 0,
    chatListRenders: 0,
    peakMountedSessionRoutes: 0,
    peakLiveWorkspaces: 0,
    peakMountedSessionViews: 0,
    peakMountedChatLists: 0,
};

function snapshot(): WorkspacePerformanceSnapshot {
    return { ...counters };
}

function publishDevSnapshot(): void {
    if (typeof __DEV__ === 'undefined' || !__DEV__ || typeof globalThis === 'undefined') {
        return;
    }

    (globalThis as Record<string, unknown>).__sageWorkspacePerformance = snapshot();
}

export function registerWorkspaceMount(kind: WorkspaceMountKind): () => void {
    const key = kind === 'route' ? 'mountedSessionRoutes' : 'liveWorkspaces';
    const peakKey = kind === 'route' ? 'peakMountedSessionRoutes' : 'peakLiveWorkspaces';
    counters[key] += 1;
    counters[peakKey] = Math.max(counters[peakKey], counters[key]);
    publishDevSnapshot();

    let isRegistered = true;
    return () => {
        if (!isRegistered) return;
        isRegistered = false;
        counters[key] = Math.max(0, counters[key] - 1);
        publishDevSnapshot();
    };
}

export function registerWorkspaceViewMount(kind: WorkspaceViewKind): () => void {
    const key = kind === 'session-view' ? 'mountedSessionViews' : 'mountedChatLists';
    const peakKey = kind === 'session-view' ? 'peakMountedSessionViews' : 'peakMountedChatLists';
    counters[key] += 1;
    counters[peakKey] = Math.max(counters[peakKey], counters[key]);
    publishDevSnapshot();

    let isRegistered = true;
    return () => {
        if (!isRegistered) return;
        isRegistered = false;
        counters[key] = Math.max(0, counters[key] - 1);
        publishDevSnapshot();
    };
}

export function recordWorkspaceViewRender(kind: WorkspaceViewKind): void {
    const key = kind === 'session-view' ? 'sessionViewRenders' : 'chatListRenders';
    counters[key] += 1;
    publishDevSnapshot();
}

export function getWorkspacePerformanceSnapshot(): WorkspacePerformanceSnapshot {
    return snapshot();
}

export function resetWorkspacePerformanceForTests(): void {
    counters.mountedSessionRoutes = 0;
    counters.liveWorkspaces = 0;
    counters.mountedSessionViews = 0;
    counters.mountedChatLists = 0;
    counters.sessionViewRenders = 0;
    counters.chatListRenders = 0;
    counters.peakMountedSessionRoutes = 0;
    counters.peakLiveWorkspaces = 0;
    counters.peakMountedSessionViews = 0;
    counters.peakMountedChatLists = 0;
    publishDevSnapshot();
}

publishDevSnapshot();
