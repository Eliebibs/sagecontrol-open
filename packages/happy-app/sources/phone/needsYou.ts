const RAW_KEYS = ['command', 'file_path', 'path', 'url', 'pattern', 'query'];
const RAW_FALLBACK_MAX = 4000;

export function requestDetail(toolInput: unknown): { raw: string; description: string } {
    if (toolInput === null || toolInput === undefined) return { raw: '', description: '' };
    if (typeof toolInput === 'string') return { raw: toolInput.trim(), description: '' };
    if (typeof toolInput !== 'object') return { raw: String(toolInput), description: '' };
    const o = toolInput as Record<string, unknown>;
    const description = typeof o.description === 'string' ? o.description.trim() : '';
    for (const k of RAW_KEYS) {
        const v = o[k];
        if (typeof v === 'string' && v.trim()) return { raw: v.trim(), description };
    }
    const rest: Record<string, unknown> = { ...o };
    delete rest.description;
    let json = '';
    try { json = Object.keys(rest).length ? JSON.stringify(rest, null, 2) : ''; } catch { json = ''; }
    return { raw: json.slice(0, RAW_FALLBACK_MAX), description };
}

export function entryKey(sessionId: string, requestId?: string | null): string {
    return `${sessionId}:${requestId ?? 'unread'}`;
}

export interface Receipt {
    key: string;
    kind: 'allowed' | 'denied';
    name: string;
    index: number;
}

export type NeedsYouItem<E> =
    | { type: 'entry'; key: string; entry: E }
    | { type: 'receipt'; key: string; receipt: Receipt };

export function mergeReceipts<E>(entries: Array<{ key: string; entry: E }>, receipts: Receipt[]): Array<NeedsYouItem<E>> {
    const live = new Set(entries.map((e) => e.key));
    const items: Array<NeedsYouItem<E>> = entries.map((e) => ({ type: 'entry', key: e.key, entry: e.entry }));
    for (const r of [...receipts].sort((a, b) => a.index - b.index)) {
        if (live.has(r.key)) continue;
        items.splice(Math.min(r.index, items.length), 0, { type: 'receipt', key: r.key, receipt: r });
    }
    return items;
}
