import * as React from 'react';

import { subscribeClock } from './sharedClock';

export function useNow(active: boolean = true, granularityMs = 1000): number {
    const [now, setNow] = React.useState(() => Date.now());
    React.useEffect(() => {
        if (!active) return;
        setNow(Date.now());
        return subscribeClock(granularityMs, setNow);
    }, [active, granularityMs]);
    return now;
}
