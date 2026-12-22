export function countRender(name: string): void {
    if (typeof __DEV__ === 'undefined' || !__DEV__) return;
    const g = globalThis as unknown as { __sageRenderCounts?: Record<string, number> };
    const counts = g.__sageRenderCounts ?? (g.__sageRenderCounts = {});
    counts[name] = (counts[name] ?? 0) + 1;
}

export const useRenderCount = countRender;
