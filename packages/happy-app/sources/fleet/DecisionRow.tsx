import * as React from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';

import type { FleetEntry } from '@/components/fleetAttention';
import { OrbitButton, OrbitPressable, OrbitText, StatusGlyph } from '@/orbit';
import { focusSession } from '@/panes/commands';
import { decidePermission } from '@/sync/decide';
import { t } from '@/text';
import { rowActionFor } from './fleetModel';
import { fleetEnter, fleetExit, fleetLayout } from './fleetMotion';

export const DecisionRow = React.memo(function DecisionRow({ entry, onDecided, onDecideFailed }: {
    entry: FleetEntry;
    onDecided: (requestId: string) => void;
    onDecideFailed: (requestId: string) => void;
}) {
    const { theme } = useUnistyles();
    const c = theme.orbit.colors;
    const request = entry.attention === 'blocked' ? entry.pendingRequest : null;
    const inline = request ? rowActionFor(request.tool, request.toolInput) === 'decide' : false;
    const unread = entry.attention !== 'blocked';
    const ask = request ? (request.tool === 'AskUserQuestion' ? t('fleetRail.hasQuestion') : t('fleetRail.askAllow', { tool: request.tool })) : entry.outcome || t('fleetRail.finishedUnread');

    const decide = React.useCallback((decision: 'allow' | 'deny') => {
        if (!request) return;
        onDecided(request.requestId);
        decidePermission({ sessionId: entry.sessionId, requestId: request.requestId, decision, tool: request.tool })
            .catch((error) => {
                console.warn('[fleet] decision failed', error);
                onDecideFailed(request.requestId);
            });
    }, [entry.sessionId, request, onDecided, onDecideFailed]);

    return (
        <Animated.View layout={fleetLayout} entering={fleetEnter} exiting={fleetExit}>
            <View
                style={{
                    borderRadius: theme.orbit.radius.control,
                    backgroundColor: unread ? c.readyMuted : c.needsYouMuted,
                    overflow: 'hidden',
                }}
            >
                <OrbitPressable
                    onPress={() => { focusSession(entry.sessionId); }}
                    hover
                    hoverColor={unread ? c.readyMuted : c.needsYouMuted}
                    accessibilityLabel={`${entry.name}. ${ask}`}
                    style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: theme.orbit.space[3],
                        paddingHorizontal: theme.orbit.space[3],
                        paddingVertical: theme.orbit.space[2],
                        minHeight: 44,
                    }}
                >
                    <View style={{ width: theme.orbit.size.glyph + 8, alignItems: 'center' }}>
                        <StatusGlyph state={unread ? 'readyUnread' : 'needsYou'} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.orbit.space[2] }}>
                            <View style={{ flexShrink: 1 }}>
                                <OrbitText variant="label" weight="semibold" numberOfLines={1}>{entry.name}</OrbitText>
                            </View>
                            {entry.project ? (
                                <View style={{ flexShrink: 2 }}>
                                    <OrbitText variant="label" tone="soft" numberOfLines={1}>{entry.project}</OrbitText>
                                </View>
                            ) : null}
                        </View>
                        <OrbitText variant={request ? 'mono' : 'label'} tone={request ? 'ink' : entry.outcome ? 'soft' : 'ready'} numberOfLines={1}>{ask}</OrbitText>
                    </View>
                </OrbitPressable>
                {request ? (
                    <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: theme.orbit.space[1], paddingHorizontal: theme.orbit.space[2], paddingBottom: theme.orbit.space[2] }}>
                        {inline ? (
                            <>
                                <OrbitButton variant="quiet" size="sm" label={t('fleetRail.deny')} haptic="refuse" onPress={() => decide('deny')} />
                                <OrbitButton variant="primary" size="sm" label={t('fleetRail.allow')} onPress={() => decide('allow')} />
                            </>
                        ) : (
                            <OrbitButton variant="quiet" size="sm" label={t('fleetRail.review')} onPress={() => { focusSession(entry.sessionId); }} />
                        )}
                    </View>
                ) : null}
            </View>
        </Animated.View>
    );
});
