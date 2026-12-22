let stashed: string | null = null;

export function stashDeferredLink(url: string): void {
    stashed = url;
}

export function takeDeferredLink(): string | null {
    const url = stashed;
    stashed = null;
    return url;
}

export function hasDeferredLink(): boolean {
    return stashed !== null;
}

export function linkToRoute(url: string): string | null {
    const match = url.trim().match(/^sagecontrol:\/\/\/?([^?#]*)(\?[^#]*)?/i);
    if (!match) return null;
    const path = match[1].replace(/\/+$/, '');
    if (!path) return null;
    return `/${path}${match[2] ?? ''}`;
}
