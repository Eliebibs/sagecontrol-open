import type { DictationState } from './useDictation';

export type DictationPanelPhase = 'hidden' | 'connecting' | 'listening' | 'failed';

export function panelPhase(state: DictationState, failure: string | null): DictationPanelPhase {
    if (failure) return 'failed';
    if (state === 'listening') return 'listening';
    if (state === 'connecting') return 'connecting';
    return 'hidden';
}

export const PANEL_MIN_PHONE = 260;
export const PANEL_DESKTOP = 120;

export function panelHeight(phone: boolean, lastKeyboardHeight: number): number {
    return phone ? Math.max(PANEL_MIN_PHONE, Math.round(lastKeyboardHeight)) : PANEL_DESKTOP;
}

export type DictationDebugKind = 'offline' | 'unavailable' | 'generic';

export const PANEL_STOP_SIZE = 56;
export const PANEL_BARS = 33;
