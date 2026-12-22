import * as React from 'react';
import { useRealtimeStatus, useRealtimeMode } from '@/sync/storage';
import { toggleVoiceSession } from './voiceControl';
import { deriveVoiceVisual, type VoiceVisual } from './voiceVisualState';

export interface VoiceControl extends VoiceVisual {
    toggle: (sessionId?: string | null) => void;
}

export function useVoiceControl(): VoiceControl {
    const status = useRealtimeStatus();
    const mode = useRealtimeMode();

    const visual = React.useMemo(() => deriveVoiceVisual(status, mode), [status, mode]);

    const toggle = React.useCallback((sessionId?: string | null) => {
        void toggleVoiceSession(sessionId);
    }, []);

    return { ...visual, toggle };
}
