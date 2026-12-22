import { afterEach, describe, expect, it } from 'vitest';

import {
    getWorkspacePerformanceSnapshot,
    recordWorkspaceViewRender,
    registerWorkspaceMount,
    registerWorkspaceViewMount,
    resetWorkspacePerformanceForTests,
} from './workspace-performance';

afterEach(resetWorkspacePerformanceForTests);

describe('workspace performance instrumentation', () => {
    it('tracks retained routes separately from live workspace trees', () => {
        const unregisterRoute = registerWorkspaceMount('route');
        const unregisterLiveWorkspace = registerWorkspaceMount('live-workspace');

        expect(getWorkspacePerformanceSnapshot()).toEqual({
            mountedSessionRoutes: 1,
            liveWorkspaces: 1,
            mountedSessionViews: 0,
            mountedChatLists: 0,
            sessionViewRenders: 0,
            chatListRenders: 0,
            peakMountedSessionRoutes: 1,
            peakLiveWorkspaces: 1,
            peakMountedSessionViews: 0,
            peakMountedChatLists: 0,
        });

        unregisterLiveWorkspace();
        unregisterRoute();

        expect(getWorkspacePerformanceSnapshot()).toMatchObject({
            mountedSessionRoutes: 0,
            liveWorkspaces: 0,
        });
    });

    it('makes cleanup idempotent under React development remounts', () => {
        const unregister = registerWorkspaceMount('live-workspace');

        unregister();
        unregister();

        expect(getWorkspacePerformanceSnapshot().liveWorkspaces).toBe(0);
    });

    it('tracks chat-surface mounts, peaks, renders, and cleanup', () => {
        const unregisterSessionView = registerWorkspaceViewMount('session-view');
        const unregisterFirstChatList = registerWorkspaceViewMount('chat-list');
        const unregisterSecondChatList = registerWorkspaceViewMount('chat-list');
        recordWorkspaceViewRender('session-view');
        recordWorkspaceViewRender('session-view');
        recordWorkspaceViewRender('chat-list');

        expect(getWorkspacePerformanceSnapshot()).toMatchObject({
            mountedSessionViews: 1,
            mountedChatLists: 2,
            sessionViewRenders: 2,
            chatListRenders: 1,
            peakMountedSessionViews: 1,
            peakMountedChatLists: 2,
        });

        unregisterSessionView();
        unregisterFirstChatList();
        unregisterSecondChatList();
        expect(getWorkspacePerformanceSnapshot()).toMatchObject({
            mountedSessionViews: 0,
            mountedChatLists: 0,
        });
    });
});
