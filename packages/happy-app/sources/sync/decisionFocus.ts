const pending = new Set<string>();

export function requestDecisionFocus(sessionId: string): void {
    pending.add(sessionId);
}

export function consumeDecisionFocus(sessionId: string): boolean {
    return pending.delete(sessionId);
}
