export type PermissionShortNames = Partial<Record<string, string>>;

export const PERMISSION_SHORT_KEYS: Record<string, string> = {
    default: 'ask',
    plan: 'plan',
    dontAsk: 'dontAsk',
    acceptEdits: 'edits',
    bypassPermissions: 'bypass',
    'read-only': 'readOnly',
    'safe-yolo': 'safe',
    yolo: 'yolo',
    auto_edit: 'autoEdit',
};

export function permissionShortLabel(
    key: string | null | undefined,
    name: string | null | undefined,
    shortNames: PermissionShortNames,
): string {
    if (key) {
        const mapped = shortNames[key];
        if (mapped) return mapped;
    }
    return (name ?? '').trim();
}

export function modelShortLabel(name: string | null | undefined, defaultLabel: string): string {
    const n = (name ?? '').trim();
    if (!n || /^default( model)?$/i.test(n)) return defaultLabel;
    return n;
}

export function modeChipLabel(input: {
    modelName: string | null | undefined;
    permissionKey: string | null | undefined;
    permissionName: string | null | undefined;
    shortNames: PermissionShortNames;
    defaultModelLabel: string;
}): string {
    const model = modelShortLabel(input.modelName, input.defaultModelLabel);
    const perm = permissionShortLabel(input.permissionKey, input.permissionName, input.shortNames);
    return [model, perm].filter(Boolean).join(' · ');
}

export const CONTEXT_RING_THRESHOLD = 0.8;

export function contextFraction(contextSize: number | undefined, contextWindow: number | undefined): number {
    if (!contextSize || !contextWindow || contextWindow <= 0) return 0;
    return Math.min(1, contextSize / contextWindow);
}

export function showContextRing(contextSize: number | undefined, contextWindow: number | undefined): boolean {
    return contextFraction(contextSize, contextWindow) > CONTEXT_RING_THRESHOLD;
}
