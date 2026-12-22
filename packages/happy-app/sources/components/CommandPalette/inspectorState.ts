import { storage, useLocalSetting } from '@/sync/storage';

export function isInspectorOpen(): boolean {
    return !!storage.getState().localSettings.inspectorOpen;
}

export function setInspectorOpen(open: boolean): void {
    storage.getState().applyLocalSettings({ inspectorOpen: open });
}

export function toggleInspector(): void {
    setInspectorOpen(!isInspectorOpen());
}

export function useInspectorOpen(): boolean {
    return !!useLocalSetting('inspectorOpen');
}
