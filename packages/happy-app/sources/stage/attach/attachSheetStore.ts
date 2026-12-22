import type * as React from 'react';
import type { View } from 'react-native';
import type { TileAvailability, TileId } from './attachRules';

export type AttachSheetRequest = {
    anchor: React.RefObject<View | null> | null;
    availability: Record<TileId, TileAvailability>;
    remaining: number;
    onChoose: (tile: TileId) => void;
};

let current: AttachSheetRequest | null = null;
const listeners = new Set<() => void>();

function emit() { listeners.forEach((l) => l()); }

export const attachSheetStore = {
    open(request: AttachSheetRequest) { current = request; emit(); },
    close() { if (current) { current = null; emit(); } },
    get(): AttachSheetRequest | null { return current; },
    subscribe(listener: () => void) {
        listeners.add(listener);
        return () => { listeners.delete(listener); };
    },
};
