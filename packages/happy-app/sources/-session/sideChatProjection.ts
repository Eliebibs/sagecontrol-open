export function pruneClosedSideChatIds(
    closedIds: Set<string>,
    liveSideChatIds: readonly string[],
    isProjectionEnabled: boolean,
): Set<string> {
    if (!isProjectionEnabled || closedIds.size === 0) return closedIds;
    const liveIds = new Set(liveSideChatIds);
    const retained = new Set<string>();
    let changed = false;
    closedIds.forEach((id) => {
        if (liveIds.has(id)) retained.add(id);
        else changed = true;
    });
    return changed ? retained : closedIds;
}
