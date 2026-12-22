export type HeaderSessionState = 'disconnected' | 'thinking' | 'waiting' | 'permission_required';

export function statusDetail(state: HeaderSessionState, statusText: string, shouldShow: boolean, workingWord: string): string {
    if (state === 'permission_required') return '';
    if (state === 'waiting' && !shouldShow) return '';
    const parts = statusText.split(' · ').map((p) => p.trim()).filter(Boolean);
    const kept = parts.filter((p) => !p.endsWith('…') && !p.endsWith('...'));
    if (state === 'thinking' && kept[0]?.toLowerCase() === workingWord.toLowerCase()) kept.shift();
    return kept.join(' · ');
}

export function joinSubtitle(parts: Array<string | null | undefined | false>): string {
    return parts.filter((p): p is string => typeof p === 'string' && p.trim().length > 0).join(' · ');
}

export function pathBasename(path: string | null | undefined): string {
    if (!path) return '';
    const segments = path.split(/[/\\]/).filter(Boolean);
    return segments[segments.length - 1] ?? '';
}
