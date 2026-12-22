export type StatusState = 'needsYou' | 'working' | 'ready' | 'readyUnread' | 'off';

const LABELS: Record<StatusState, string> = {
    needsYou: 'Needs you',
    working: 'Working',
    ready: 'Ready',
    readyUnread: 'Ready',
    off: 'Asleep',
};

export function statusLabel(state: StatusState): string {
    return LABELS[state];
}
