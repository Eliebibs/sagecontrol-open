import { create } from 'zustand';
import type { AttachmentPreview } from '@/hooks/useImagePicker';

export interface StashedMessage {
    text: string;
    images: AttachmentPreview[];
    stashedAt: number;
}

interface MessageStashState {
    stashes: Record<string, StashedMessage>;
    stash: (sessionId: string, entry: Omit<StashedMessage, 'stashedAt'>) => void;
    pop: (sessionId: string) => StashedMessage | null;
}

export const useMessageStashStore = create<MessageStashState>((set, get) => ({
    stashes: {},
    stash: (sessionId, entry) => {
        set((state) => ({
            stashes: { ...state.stashes, [sessionId]: { ...entry, stashedAt: Date.now() } },
        }));
    },
    pop: (sessionId) => {
        const entry = get().stashes[sessionId] ?? null;
        if (entry) {
            set((state) => {
                const next = { ...state.stashes };
                delete next[sessionId];
                return { stashes: next };
            });
        }
        return entry;
    },
}));

export function useMessageStash(sessionId: string): StashedMessage | null {
    return useMessageStashStore((s) => s.stashes[sessionId] ?? null);
}

export function stashPreview(entry: StashedMessage, maxLength: number = 48): string {
    const flat = entry.text.replace(/\s+/g, ' ').trim();
    if (flat.length <= maxLength) return flat;
    return `${flat.slice(0, maxLength).trimEnd()}…`;
}
