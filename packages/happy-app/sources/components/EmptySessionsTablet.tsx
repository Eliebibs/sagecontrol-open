import * as React from 'react';
import { EmptyStage } from '@/stage/EmptyStage';
import { SessionPanes } from '@/panes/SessionPanes';
import { collectLeaves } from '@/panes/paneTree';
import { usePanesStore } from '@/panes/panesStore';

export function EmptySessionsTablet() {
    const hasPendingLaunch = usePanesStore((s) => collectLeaves(s.root).some((l) => !!l.pending));
    if (hasPendingLaunch) return <SessionPanes id="" />;
    return <EmptyStage />;
}
