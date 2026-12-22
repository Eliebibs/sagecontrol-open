import * as React from 'react';

export function useStableSelector<S, T>(
    useStore: <U>(selector: (state: S) => U) => U,
    select: (state: S) => T,
    isEqual: (a: T, b: T) => boolean,
): T {
    const last = React.useRef<{ value: T } | null>(null);
    return useStore((state) => {
        const next = select(state);
        if (last.current && isEqual(last.current.value, next)) return last.current.value;
        last.current = { value: next };
        return next;
    });
}

export function shallowRecordEqual(a: object, b: object, ignore?: ReadonlySet<string>): boolean {
    const ka = Object.keys(a).filter((k) => !ignore?.has(k));
    const kb = Object.keys(b).filter((k) => !ignore?.has(k));
    if (ka.length !== kb.length) return false;
    for (const k of ka) {
        if (!Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) return false;
    }
    return true;
}
