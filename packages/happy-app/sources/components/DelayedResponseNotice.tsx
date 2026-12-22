import * as React from 'react';
import { View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import { sync } from '@/sync/sync';
import { apiSocket } from '@/sync/apiSocket';
import { OrbitButton, OrbitText } from '@/orbit';
import { t } from '@/text';
import { storage } from '@/sync/storage';
import { Modal } from '@/modal';
import { useSilenceExplanation } from '@/hooks/useResponseStatus';
import { useSessionQuickActions } from '@/hooks/useSessionQuickActions';
import { useRouter } from 'expo-router';

export function DelayedResponseNotice({ sessionId }: { sessionId: string }) {
    const { theme } = useUnistyles();
    const session = storage(state => state.sessions[sessionId]);
    if (!session) return null;
    return <DelayedResponseNoticeBody sessionId={sessionId} session={session} theme={theme} />;
}

function DelayedResponseNoticeBody({ sessionId, session, theme }: { sessionId: string; session: NonNullable<ReturnType<typeof storage.getState>['sessions'][string]>; theme: ReturnType<typeof useUnistyles>['theme'] }) {
    const explanation = useSilenceExplanation(session);
    const { canResume, resumeSession } = useSessionQuickActions(session);
    const router = useRouter();
    const known = explanation.cause !== 'unknown';
    const action = known ? explanation.action : undefined;
    const runAction = () => {
        if (!action) return;
        if (action.kind === 'openAgentLB') {
            const { AgentLBDialog } = require('@/agent-lb/AgentLBDialog') as typeof import('@/agent-lb/AgentLBDialog');
            Modal.show({ component: AgentLBDialog } as never);
        } else if (action.kind === 'resume') {
            resumeSession();
        } else if (action.kind === 'openMachine' && session.metadata?.machineId) {
            router.push(`/machine/${session.metadata.machineId}` as never);
        } else {
            void refresh();
        }
    };
    const actionable = action && action.kind !== 'switchModel' && (action.kind !== 'resume' || canResume);
    const [checking, setChecking] = React.useState(false);
    const refresh = async () => {
        setChecking(true);
        let timeout: ReturnType<typeof setTimeout> | undefined;
        try {
            await Promise.race([
                apiSocket.sessionRPC(sessionId, 'sync-messages', {}),
                new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Refresh timed out')), 15_000); }),
            ]);
        } catch {
        } finally {
            if (timeout) clearTimeout(timeout);
            sync.onSessionVisible(sessionId);
            setChecking(false);
        }
    };
    return (
        <View testID="delayed-response-notice" style={{ flexDirection: 'row', alignItems: 'center', gap: theme.orbit.space[2], paddingHorizontal: theme.orbit.space[3] }}>
            <View style={{ flexShrink: 1 }}>
                <OrbitText variant="label" tone="soft" numberOfLines={2}>{known ? `${explanation.title}. ${explanation.body}` : t('stage.composer.delayed')}</OrbitText>
            </View>
            {known && !actionable ? null : (
                <OrbitButton
                    variant="quiet"
                    size="sm"
                    label={checking ? t('stage.composer.refreshing') : actionable ? action!.label : t('stage.composer.refresh')}
                    disabled={checking}
                    onPress={actionable ? runAction : refresh}
                />
            )}
        </View>
    );
}
