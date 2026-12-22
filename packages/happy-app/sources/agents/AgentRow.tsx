import * as React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useUnistyles } from 'react-native-unistyles';

import { OrbitIcon } from '@/orbit/Icon';
import { OrbitPressable } from '@/orbit/Pressable';
import { OrbitText } from '@/orbit/Text';
import { StatusGlyph } from '@/orbit/StatusGlyph';
import type { StatusState } from '@/orbit/status';
import { paneAttention } from '@/panes/commands';
import { storage } from '@/sync/storage';
import { t } from '@/text';

import { type AgentCard } from './agentsStore';
import { formatLastActive, isSessionRunning, liveEpisodeSessionId } from './agentFormat';
import { charterFirstLine } from './agentSearch';

export function useAgentStatusState(card: AgentCard): StatusState {
    const liveSessionId = liveEpisodeSessionId(card);
    const thinking = storage((s) => (liveSessionId ? !!s.sessions[liveSessionId]?.thinking : false));
    storage((s) => s.unreadSessionIds);
    const attention = liveSessionId ? paneAttention(liveSessionId) : 'none';
    if (attention === 'blocked') return 'needsYou';
    if (attention === 'unread') return 'readyUnread';
    if (isSessionRunning(card)) return thinking ? 'working' : 'ready';
    return 'off';
}

function RowControl({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
    const { theme } = useUnistyles();
    return (
        <OrbitPressable
            hitSlop={8}
            hover
            hoverColor={theme.orbit.colors.raisedHigh}
            onPress={onPress}
            accessibilityLabel={label}
            style={{ width: 28, height: 28, borderRadius: theme.orbit.radius.control, alignItems: 'center', justifyContent: 'center' }}
        >
            {children}
        </OrbitPressable>
    );
}

export function AgentRow({
    card,
    project,
    onPress,
    onArchive,
    onToggleImmortal,
    onQuickRevive,
    showDivider = false,
}: {
    card: AgentCard;
    project: string;
    onPress: () => void;
    onArchive: () => void;
    onToggleImmortal?: () => void;
    onQuickRevive?: () => void;
    showDivider?: boolean;
}) {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const state = useAgentStatusState(card);
    const charter = charterFirstLine(card.charter);
    const lastActive = formatLastActive(card);
    const isArchived = card.state === 'archived';
    const stateLabel = isArchived ? t('guildRow.archived') : (isSessionRunning(card) ? t('guildRow.live') : t('guildRow.dormant'));
    const displayLabel = state === 'needsYou' ? t('guildRow.blocked') : stateLabel;
    const meta = [project, card.modelMode, lastActive].filter(Boolean).join(' · ');
    const slot = o.size.icon + o.space[1];

    return (
        <View>
            <OrbitPressable
                hover
                hoverColor={o.colors.raised}
                onPress={onPress}
                accessibilityLabel={`Agent ${card.name}`}
                style={{
                    minHeight: o.size.rowDesktop + o.space[3],
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: o.space[3],
                    paddingHorizontal: o.space[3],
                    paddingVertical: o.space[2],
                }}
            >
                <View style={{ width: slot, alignItems: 'center' }}>
                    <StatusGlyph state={state} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: o.space[2] }}>
                        <OrbitText variant="body" weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>
                            {card.name || t('sidebar.untitledAgent')}
                        </OrbitText>
                        <OrbitText variant="label" tone={state === 'needsYou' ? 'needsYou' : 'soft'} numberOfLines={1}>{displayLabel}</OrbitText>
                        {card.immortal ? (
                            <Ionicons
                                name={card.immortal.status === 'ready' ? 'infinite' : 'infinite-outline'}
                                size={o.size.iconSmall}
                                color={card.immortal.gaveUpAt ? o.colors.danger : card.immortal.status === 'ready' ? o.colors.core : o.colors.inkSoft}
                                accessibilityLabel={card.immortal.gaveUpAt
                                    ? `Immortal ${card.name} needs manual revive`
                                    : `Immortal ${card.name} ${card.immortal.status}`}
                            />
                        ) : null}
                    </View>
                    <OrbitText variant="label" tone="soft" numberOfLines={1}>{charter || t('guildRow.noCharter')}</OrbitText>
                    {meta.length > 0 ? <OrbitText variant="label" tone="faint" numberOfLines={1}>{meta}</OrbitText> : null}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: o.space[1] }}>
                    {onQuickRevive ? (
                        <RowControl label={`Revive ${card.name}`} onPress={onQuickRevive}>
                            <Ionicons name="play-circle-outline" size={o.size.icon} color={o.colors.core} />
                        </RowControl>
                    ) : null}
                    {onToggleImmortal && !isArchived ? (
                        <RowControl label={card.immortal ? `Unkeep ${card.name}` : `Keep ${card.name}`} onPress={onToggleImmortal}>
                            <Ionicons
                                name={card.immortal ? 'bookmark' : 'bookmark-outline'}
                                size={o.size.iconSmall}
                                color={card.immortal ? o.colors.core : o.colors.inkSoft}
                            />
                        </RowControl>
                    ) : null}
                    {!isArchived ? (
                        <RowControl label={`Archive ${card.name}`} onPress={onArchive}>
                            <OrbitIcon name="archive" size={o.size.iconSmall} tone="soft" />
                        </RowControl>
                    ) : null}
                </View>
            </OrbitPressable>
            {showDivider ? <View style={{ height: 1, marginLeft: o.space[3] + slot + o.space[3], backgroundColor: o.colors.hairline }} /> : null}
        </View>
    );
}
