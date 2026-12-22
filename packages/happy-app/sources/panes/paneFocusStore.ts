import * as React from 'react';
import { create } from 'zustand';

interface PaneFocusState {
    leafId: string | null;
    toggle: (leafId: string) => void;
    close: () => void;
}

export const usePaneFocusStore = create<PaneFocusState>((set) => ({
    leafId: null,
    toggle: (leafId) => set((s) => ({ leafId: s.leafId === leafId ? null : leafId })),
    close: () => set({ leafId: null }),
}));

export interface PaneFocusControls {
    focused: boolean;
    toggle: () => void;
}

export const PaneFocusContext = React.createContext<PaneFocusControls | null>(null);

export function usePaneFocus(): PaneFocusControls | null {
    return React.useContext(PaneFocusContext);
}
