import { Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { isTauri } from './isTauri';

export type OpenLocalFileOutcome = 'opened' | 'copied' | 'error';

export interface OpenLocalFileResult {
    outcome: OpenLocalFileOutcome;
    error?: string;
}

async function copyToClipboard(path: string): Promise<void> {
    try {
        await Clipboard.setStringAsync(path);
    } catch {
    }
}

export async function openLocalFile(path: string): Promise<OpenLocalFileResult> {
    if (Platform.OS === 'web' && isTauri()) {
        try {
            const { openPath } = await import('@tauri-apps/plugin-opener');
            await openPath(path);
            return { outcome: 'opened' };
        } catch (e) {
            const error = e instanceof Error ? e.message : String(e);
            await copyToClipboard(path);
            return { outcome: 'error', error };
        }
    }

    await copyToClipboard(path);
    return { outcome: 'copied' };
}
