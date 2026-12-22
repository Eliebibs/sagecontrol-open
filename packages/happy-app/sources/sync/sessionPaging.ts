export interface SessionPage<T> {
    sessions: T[];
    nextCursor: string | null;
    hasNext: boolean;
}

export interface PageAllOptions {
    maxPages?: number;
}

export async function pageAllSessions<T>(
    fetchPage: (cursor: string | null) => Promise<SessionPage<T>>,
    { maxPages = 25 }: PageAllOptions = {},
): Promise<{ sessions: T[]; truncated: boolean }> {
    const out: T[] = [];
    const seenCursors = new Set<string>();
    let cursor: string | null = null;

    for (let page = 0; page < maxPages; page++) {
        const result = await fetchPage(cursor);
        out.push(...result.sessions);

        if (!result.hasNext || !result.nextCursor) {
            return { sessions: out, truncated: false };
        }
        if (seenCursors.has(result.nextCursor)) {
            return { sessions: out, truncated: false };
        }
        seenCursors.add(result.nextCursor);
        cursor = result.nextCursor;
    }

    return { sessions: out, truncated: true };
}
