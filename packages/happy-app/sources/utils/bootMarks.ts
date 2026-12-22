import * as React from 'react';
type Mark = [name: string, at: number];

export function bootMark(name: string): void {
    if (!__DEV__) return;
    const g = globalThis as { __sageBoot?: Mark[] };
    (g.__sageBoot ??= []).push([name, Math.round(performance.now() * 10) / 10]);
}

export async function bootSpan<T>(name: string, fn: () => Promise<T>): Promise<T> {
    bootMark(`${name}:start`);
    try { return await fn(); } finally { bootMark(`${name}:end`); }
}

export function useBootMarkOnce(name: string, when: boolean): void {
    const done = React.useRef(false);
    React.useEffect(() => {
        if (!__DEV__ || !when || done.current) return;
        done.current = true;
        bootMark(`${name}:committed`);
        requestAnimationFrame(() => bootMark(`${name}:frame`));
    }, [name, when]);
}
