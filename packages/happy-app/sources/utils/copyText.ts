import * as React from 'react';
import { Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';

import { haptic } from '@/orbit/haptics';

const COPIED_HOLD_MS = 1600;

export async function copyPlainText(text: string): Promise<boolean> {
    try {
        await Clipboard.setStringAsync(text);
        haptic('confirm');
        return true;
    } catch (error) {
        console.warn('[copy] clipboard write failed', error);
        haptic('refuse');
        return false;
    }
}

export function useCopied(): { copied: boolean; copy: (text: string) => void } {
    const [copied, setCopied] = React.useState(false);
    const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    React.useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
    const copy = React.useCallback((text: string) => {
        void copyPlainText(text).then((ok) => {
            if (!ok) return;
            setCopied(true);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => setCopied(false), COPIED_HOLD_MS);
        });
    }, []);
    return { copied, copy };
}

export function plainTextOfSelection(selected: string): string {
    return selected.replace(/ /g, ' ').replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '');
}

let installed = false;
export function installPlainTextCopy(): void {
    if (installed || Platform.OS !== 'web' || typeof document === 'undefined') return;
    installed = true;
    document.addEventListener('copy', (event) => {
        const target = event.target as HTMLElement | null;
        if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.isContentEditable)) return;
        const text = plainTextOfSelection(window.getSelection()?.toString() ?? '');
        if (!text || !event.clipboardData) return;
        event.clipboardData.setData('text/plain', text);
        event.preventDefault();
    });
}
