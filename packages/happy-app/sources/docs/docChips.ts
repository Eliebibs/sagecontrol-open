import { storage } from '@/sync/storage';

export type DocChip = { id: string; title: string };

const MAX_CHIPS = 8;

export function docChipsFor(sessionId: string): DocChip[] {
    return storage.getState().localSettings.sessionDocChips?.[sessionId] ?? [];
}

export function noteDocChip(sessionId: string, chip: DocChip): void {
    const settings = storage.getState().localSettings;
    const all = settings.sessionDocChips ?? {};
    const current = all[sessionId] ?? [];

    if (current[0]?.id === chip.id && current[0]?.title === chip.title) return;

    const next = [chip, ...current.filter((entry) => entry.id !== chip.id)].slice(0, MAX_CHIPS);
    storage.getState().applyLocalSettings({
        sessionDocChips: { ...all, [sessionId]: next },
    });
}

export function forgetDocChip(sessionId: string, docId: string): void {
    const settings = storage.getState().localSettings;
    const all = settings.sessionDocChips ?? {};
    const current = all[sessionId] ?? [];
    const next = current.filter((entry) => entry.id !== docId);
    if (next.length === current.length) return;
    storage.getState().applyLocalSettings({
        sessionDocChips: { ...all, [sessionId]: next },
    });
}
