import * as React from 'react';
import { AGENT_HEADER_HEIGHT } from '@/stage/AgentHeader';
import { ScrollView, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';

import { useSessionAlerts, activeAlerts } from '@/agents/agentAlerts';
import { Glass, OrbitButton, OrbitIcon, OrbitText, type OrbitTone } from '@/orbit';
import { storage } from '@/sync/storage';
import { t } from '@/text';

import type { AgentAlertSeverity } from '@slopus/happy-wire';

const SEVERITY_TONE: Record<AgentAlertSeverity, OrbitTone> = { info: 'core', warning: 'needsYou', critical: 'danger' };

export const PaneAlertOverlay = React.memo(({ sessionId }: { sessionId: string }) => {
    const { theme } = useUnistyles();
    const s = theme.orbit.space;
    const alerts = useSessionAlerts(sessionId);
    const dismissedIds = storage((st) => st.localSettings.sessionDismissedAlerts?.[sessionId]);

    const active = React.useMemo(
        () => activeAlerts(alerts, dismissedIds ?? []),
        [alerts, dismissedIds],
    );
    if (active.length === 0) return null;

    const alert = active[0];
    const tone = SEVERITY_TONE[alert.severity] ?? 'core';
    const dismiss = () => {
        const cur = storage.getState().localSettings.sessionDismissedAlerts ?? {};
        const prev = cur[sessionId] ?? [];
        if (prev.includes(alert.id)) return;
        storage.getState().applyLocalSettings({
            sessionDismissedAlerts: { ...cur, [sessionId]: [...prev, alert.id] },
        });
    };

    return (
        <View style={{ position: 'absolute', top: AGENT_HEADER_HEIGHT, left: 0, right: 0, zIndex: 1900, padding: s[3], alignItems: 'center' }} pointerEvents="box-none">
            <Animated.View
                key={alert.id}
                entering={FadeIn.duration(theme.orbit.motion.duration.enter)}
                exiting={FadeOut.duration(theme.orbit.motion.duration.move)}
                style={{ width: '100%', maxWidth: 520 }}
                accessibilityLabel={t('alertOverlay.label', { title: alert.title })}
            >
                <Glass radius="float" style={{ padding: s[4], gap: s[2] }}>
                    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: s[3] }}>
                        <OrbitIcon name="warning" tone={tone} />
                        <View style={{ flex: 1, minWidth: 0 }}>
                            <OrbitText variant="body" weight="semibold" numberOfLines={2}>{alert.title}</OrbitText>
                        </View>
                        <OrbitButton variant="quiet" size="sm" label={t('stage.alert.dismiss')} accessibilityLabel={t('alertOverlay.dismissLabel')} onPress={dismiss} />
                    </View>
                    {alert.body.trim() ? (
                        <ScrollView style={{ maxHeight: 160 }}>
                            <OrbitText variant="label" tone="soft">{alert.body}</OrbitText>
                        </ScrollView>
                    ) : null}
                    {active.length > 1 ? (
                        <OrbitText variant="micro" tone="faint">{t('alertOverlay.earlier', { count: active.length - 1 })}</OrbitText>
                    ) : null}
                </Glass>
            </Animated.View>
        </View>
    );
});
