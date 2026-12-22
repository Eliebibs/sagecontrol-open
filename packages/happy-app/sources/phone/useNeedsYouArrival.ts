import * as React from 'react';
import { AppState } from 'react-native';
import { useNeedsYouCount } from '@/components/fleetAttention';
import { haptic } from '@/orbit';

export function useNeedsYouArrival(): void {
    const count = useNeedsYouCount();
    const last = React.useRef<number | null>(null);
    React.useEffect(() => {
        if (last.current === null) { last.current = count; return; }
        const rose = count > last.current;
        last.current = count;
        if (rose && AppState.currentState === 'active') haptic('arrive');
    }, [count]);
}

export function NeedsYouArrival(): null {
    useNeedsYouArrival();
    return null;
}
