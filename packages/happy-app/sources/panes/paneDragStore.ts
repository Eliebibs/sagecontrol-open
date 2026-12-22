import { create } from 'zustand';

import type { DropZone } from './paneTree';
import { usePanesStore } from './panesStore';
import { persistCurrentLayout } from './panesStore';

export interface PaneRect { x: number; y: number; width: number; height: number }

interface PaneDragState {
    dragging: string | null;
    pointer: { x: number; y: number } | null;
    target: { leafId: string; zone: DropZone } | null;
    rects: Record<string, PaneRect>;

    registerRect: (leafId: string, rect: PaneRect) => void;
    unregisterRect: (leafId: string) => void;
    startDrag: (leafId: string, x: number, y: number) => void;
    updateDrag: (x: number, y: number) => void;
    endDrag: () => void;
    cancelDrag: () => void;
}

export function zoneFor(rect: PaneRect, x: number, y: number): DropZone {
    const fx = (x - rect.x) / rect.width;
    const fy = (y - rect.y) / rect.height;
    const EDGE = 0.25;
    const bands: Array<{ zone: DropZone; depth: number }> = [];
    if (fx < EDGE) bands.push({ zone: 'left', depth: fx });
    if (fx > 1 - EDGE) bands.push({ zone: 'right', depth: 1 - fx });
    if (fy < EDGE) bands.push({ zone: 'top', depth: fy });
    if (fy > 1 - EDGE) bands.push({ zone: 'bottom', depth: 1 - fy });
    if (bands.length === 0) return 'center';
    bands.sort((a, b) => a.depth - b.depth);
    return bands[0].zone;
}

function deriveTarget(
    rects: Record<string, PaneRect>,
    dragging: string,
    x: number,
    y: number,
): { leafId: string; zone: DropZone } | null {
    for (const [leafId, rect] of Object.entries(rects)) {
        if (leafId === dragging) continue;
        if (x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height) {
            return { leafId, zone: zoneFor(rect, x, y) };
        }
    }
    return null;
}

export const usePaneDragStore = create<PaneDragState>((set, get) => ({
    dragging: null,
    pointer: null,
    target: null,
    rects: {},

    registerRect: (leafId, rect) => set((s) => ({ rects: { ...s.rects, [leafId]: rect } })),
    unregisterRect: (leafId) => set((s) => {
        const rects = { ...s.rects };
        delete rects[leafId];
        return { rects };
    }),

    startDrag: (leafId, x, y) => set((s) => ({
        dragging: leafId,
        pointer: { x, y },
        target: deriveTarget(s.rects, leafId, x, y),
    })),

    updateDrag: (x, y) => {
        const { dragging, rects } = get();
        if (!dragging) return;
        set({ pointer: { x, y }, target: deriveTarget(rects, dragging, x, y) });
    },

    endDrag: () => {
        const { dragging, target } = get();
        if (dragging && target) {
            usePanesStore.getState().movePane(dragging, target.leafId, target.zone);
            persistCurrentLayout();
        }
        set({ dragging: null, pointer: null, target: null });
    },

    cancelDrag: () => set({ dragging: null, pointer: null, target: null }),
}));

if (typeof __DEV__ !== 'undefined' && __DEV__ && typeof globalThis !== 'undefined') {
    (globalThis as Record<string, unknown>).__sagePaneDrag = {
        rects: () => usePaneDragStore.getState().rects,
        state: () => {
            const { dragging, target } = usePaneDragStore.getState();
            return { dragging, target };
        },
        activeRoot: () => {
            const { tabs, activeTabId } = usePanesStore.getState();
            return tabs.find((t) => t.id === activeTabId)?.root ?? null;
        },
    };
}
