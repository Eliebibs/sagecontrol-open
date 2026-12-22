export function shouldHonourDocFocus({
    currentDocId,
    incomingDocId,
    msSinceInteraction,
    interactionGraceMs = 15_000,
}: {
    currentDocId: string | undefined;
    incomingDocId: string;
    msSinceInteraction: number;
    interactionGraceMs?: number;
}): boolean {
    if (!incomingDocId) return false;
    if (currentDocId === incomingDocId) return false;
    if (!currentDocId) return true;
    return msSinceInteraction >= interactionGraceMs;
}
