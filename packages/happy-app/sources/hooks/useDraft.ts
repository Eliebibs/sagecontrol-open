import { useCallback, useEffect, useLayoutEffect, useMemo } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { storage } from '@/sync/storage';

interface UseDraftOptions {
    autoSaveInterval?: number;
}

export function useDraft(
    sessionId: string | null | undefined,
    value: string,
    onChange: (value: string) => void,
    options: UseDraftOptions = {},
) {
    const { autoSaveInterval = 2000 } = options;
    const draft = useMemo(() => ({
        value,
        saved: value,
        timeout: null as ReturnType<typeof setTimeout> | null,
    }), [sessionId]);
    useLayoutEffect(() => { draft.value = value; }, [draft, value]);
    const isFocused = useIsFocused();

    const cancelSave = useCallback(() => {
        if (draft.timeout !== null) clearTimeout(draft.timeout);
        draft.timeout = null;
    }, [draft]);

    const saveDraft = useCallback((text: string) => {
        if (!sessionId || text === draft.saved) return;
        storage.getState().updateSessionDraft(sessionId, text);
        draft.saved = text;
    }, [sessionId, draft]);

    useEffect(() => {
        if (!sessionId || !isFocused) return;
        const saved = storage.getState().sessions[sessionId]?.draft ?? '';
        draft.saved = saved;
        if (saved && !draft.value) {
            draft.value = saved;
            onChange(saved);
        }
    }, [sessionId, isFocused, onChange, draft]);

    useEffect(() => {
        cancelSave();
        if (!sessionId || draft.value === draft.saved) return;
        const wasEmpty = !draft.saved.trim();
        const isEmpty = !draft.value.trim();
        if (wasEmpty !== isEmpty) {
            saveDraft(draft.value);
        } else if (!isEmpty) {
            draft.timeout = setTimeout(() => {
                draft.timeout = null;
                saveDraft(draft.value);
            }, autoSaveInterval);
        }
        return cancelSave;
    }, [value, sessionId, autoSaveInterval, draft, saveDraft, cancelSave]);

    useEffect(() => {
        if (!sessionId) return;
        const flush = () => {
            cancelSave();
            saveDraft(draft.value);
        };
        const subscription = AppState.addEventListener('change', (state: AppStateStatus) => {
            if (state === 'background' || state === 'inactive') flush();
        });
        return () => {
            subscription.remove();
            flush();
        };
    }, [sessionId, draft, saveDraft, cancelSave]);

    const clearDraft = useCallback(() => {
        cancelSave();
        draft.value = '';
        draft.saved = '';
        if (sessionId) storage.getState().updateSessionDraft(sessionId, null);
    }, [sessionId, draft, cancelSave]);

    return { clearDraft };
}
