export interface PathPickerFilterItem {
    key: string;
    label: string;
    subtitle?: string;
}

export function pathPickerItemMatches(
    item: PathPickerFilterItem,
    query: string,
    selectedKey: string | null,
): boolean {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    if (item.key === selectedKey) return true;
    return [item.label, item.subtitle, item.key]
        .filter((s): s is string => typeof s === 'string')
        .some((s) => s.toLowerCase().includes(q));
}
