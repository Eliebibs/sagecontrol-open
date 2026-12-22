import { OPENAI_FAILURE_KEY, openAIFailureCauseOf } from './realtimeFailure';
import { tracking } from '@/track';
import { Modal } from '@/modal';
import { t } from '@/text';
import { storage } from '@/sync/storage';
import { routeTargetSessionId } from '@/panes/panesStore';
import { getVoiceMessageCount, getVoiceOnboardingPromptLoadCount } from '@/sync/persistence';
import { voiceHooks } from './hooks/voiceHooks';
import {
    getCurrentVoiceConversationId,
    getCurrentVoiceSessionDurationSeconds,
    startRealtimeSession,
    stopRealtimeSession,
} from './RealtimeSession';

export async function toggleVoiceSession(explicitSessionId?: string | null): Promise<void> {
    const status = storage.getState().realtimeStatus;

    if (status === 'connecting') return;

    if (status === 'disconnected' || status === 'error') {
        const sessionId = explicitSessionId ?? routeTargetSessionId();
        if (!sessionId) {
            Modal.alert('Voice', 'Open a session first — voice attaches to your focused agent.');
            return;
        }
        try {
            const initialPrompt = voiceHooks.onVoiceStarted(sessionId);
            const conversationId = await startRealtimeSession(sessionId, initialPrompt);
            if (conversationId) {
                const hasPro = storage.getState().purchases.entitlements['pro'] ?? false;
                tracking?.capture('voice_session_started', {
                    session_id: sessionId,
                    elevenlabs_conversation_id: conversationId,
                    has_pro: hasPro,
                    onboarding_prompt_load_count: getVoiceOnboardingPromptLoadCount(),
                    voice_message_count: getVoiceMessageCount(),
                });
            }
        } catch (error) {
            console.error('Failed to start realtime session:', error);
            const cause = openAIFailureCauseOf(error);
            Modal.alert(t('common.error'), cause ? t(OPENAI_FAILURE_KEY[cause]) : t('errors.voiceSessionFailed'));
            tracking?.capture('voice_session_error', {
                session_id: sessionId,
                elevenlabs_conversation_id: getCurrentVoiceConversationId(),
                error: error instanceof Error ? error.message : 'Unknown error',
            });
        }
        return;
    }

    if (status === 'connected') {
        const conversationId = getCurrentVoiceConversationId();
        const durationSeconds = getCurrentVoiceSessionDurationSeconds();
        await stopRealtimeSession();
        tracking?.capture('voice_session_stopped', {
            elevenlabs_conversation_id: conversationId,
            ...(durationSeconds !== undefined ? { duration_seconds: durationSeconds } : {}),
        });
        voiceHooks.onVoiceStopped();
    }
}
