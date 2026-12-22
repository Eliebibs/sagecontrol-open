export function orderByPriority<T extends { id: string }>(items: T[], priority: readonly string[]): T[] {
    if (priority.length === 0) return items;
    const byId = new Map(items.map((item) => [item.id, item] as const));
    const head: T[] = [];
    const taken = new Set<string>();
    for (const id of priority) {
        const item = byId.get(id);
        if (item && !taken.has(id)) { head.push(item); taken.add(id); }
    }
    if (head.length === 0) return items;
    return [...head, ...items.filter((item) => !taken.has(item.id))];
}

export function planMessageResync(opened: Iterable<string>, viewingId: string | null): { now: string[]; later: string[] } {
    const later = [...new Set(opened)].filter((id) => id !== viewingId);
    return { now: viewingId ? [viewingId] : [], later };
}

export function yieldToUi(ms = 0): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

export function chunk<T>(items: T[], size: number): T[][] {
    const out: T[][] = [];
    for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
    return out;
}
