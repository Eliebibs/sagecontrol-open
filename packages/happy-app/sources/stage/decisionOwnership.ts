import * as React from 'react';

const owners = new Map<string, number>();
const listeners = new Set<() => void>();

function emit() { listeners.forEach((l) => l()); }

export function registerDecisionOwner(sessionId: string): () => void {
    owners.set(sessionId, (owners.get(sessionId) ?? 0) + 1);
    emit();
    return () => {
        const n = (owners.get(sessionId) ?? 1) - 1;
        if (n <= 0) owners.delete(sessionId); else owners.set(sessionId, n);
        emit();
    };
}

export function hasDecisionOwner(sessionId: string): boolean {
    return (owners.get(sessionId) ?? 0) > 0;
}

function subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }

export function useHasDecisionOwner(sessionId: string): boolean {
    return React.useSyncExternalStore(subscribe, () => hasDecisionOwner(sessionId), () => false);
}
