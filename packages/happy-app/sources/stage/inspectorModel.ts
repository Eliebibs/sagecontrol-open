export type InspectorPanelKey = 'changes' | 'files' | 'browser' | 'docs' | 'info' | 'usage' | 'wiki' | 'sideChat';

export function inspectorPanels(opts: { wiki: boolean; sideChat: boolean }): InspectorPanelKey[] {
    const base: InspectorPanelKey[] = ['changes', 'files', 'browser', 'docs', 'info', 'usage'];
    if (opts.wiki) base.push('wiki');
    if (opts.sideChat) base.push('sideChat');
    return base;
}

export function resolveInspectorPanel(stored: string | undefined, available: InspectorPanelKey[]): InspectorPanelKey {
    return available.find((p) => p === stored) ?? available[0] ?? 'changes';
}

