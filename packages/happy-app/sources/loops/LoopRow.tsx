import * as React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useUnistyles } from 'react-native-unistyles';

import { OrbitIcon } from '@/orbit/Icon';
import { OrbitPressable } from '@/orbit/Pressable';
import { OrbitText } from '@/orbit/Text';
import { StatusGlyph } from '@/orbit/StatusGlyph';
import type { StatusState } from '@/orbit/status';
import { focusSession } from '@/panes/commands';
import { t } from '@/text';

import { cancelLoop, pauseLoop, resumeLoop } from './loopControl';
import { formatSchedule, loopStatusText, truncatePrompt } from './loopFormat';
import { type Loop, type LoopState } from './loopsStore';

export function loopStatusState(state: LoopState): StatusState {
    switch (state) {
        case 'armed': return 'working';
        case 'paused': return 'ready';
        default: return 'off';
    }
}

export function LoopRow({
    loop,
    now,
    agent,
    onPress,
    showDivider = false,
}: {
    loop: Loop;
    now: number;
    agent?: string;
    onPress?: () => void;
    showDivider?: boolean;
}) {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const status = loopStatusText(loop, now);
    const isPaused = loop.state === 'paused';
    const canToggle = loop.state === 'armed' || loop.state === 'paused';
    const preview = loop.prompt ? truncatePrompt(loop.prompt, 48) : formatSchedule(loop.schedule);
    const slot = o.size.icon + o.space[1];

    return (
        <View>
            <OrbitPressable
                hover
                hoverColor={o.colors.raised}
                onPress={onPress ?? (() => focusSession(loop.sessionId))}
                accessibilityLabel={`Loop ${loop.name}`}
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
                    <StatusGlyph state={loopStatusState(loop.state)} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                    <OrbitText variant="body" weight="semibold" numberOfLines={1}>{loop.name}</OrbitText>
                    <OrbitText variant="label" tone="soft" numberOfLines={1}>
                        {agent ? `${agent} · ${preview}` : preview}
                    </OrbitText>
                </View>
                <OrbitText variant="mono" tone="soft" numberOfLines={1}>{status}</OrbitText>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: o.space[1] }}>
                    {canToggle && (
                        <OrbitPressable
                            hitSlop={8}
                            hover
                            hoverColor={o.colors.raisedHigh}
                            onPress={() => (isPaused ? resumeLoop(loop) : pauseLoop(loop))}
                            accessibilityLabel={isPaused ? t('loopsPage.resume') : t('loopsPage.pause')}
                            style={{ width: 28, height: 28, borderRadius: o.radius.control, alignItems: 'center', justifyContent: 'center' }}
                        >
                            <Ionicons name={isPaused ? 'play-outline' : 'pause-outline'} size={o.size.iconSmall} color={o.colors.inkSoft} />
                        </OrbitPressable>
                    )}
                    <OrbitPressable
                        hitSlop={8}
                        hover
                        hoverColor={o.colors.raisedHigh}
                        onPress={() => cancelLoop(loop)}
                        accessibilityLabel={t('loopsPage.cancel')}
                        style={{ width: 28, height: 28, borderRadius: o.radius.control, alignItems: 'center', justifyContent: 'center' }}
                    >
                        <OrbitIcon name="close" size={o.size.iconSmall} tone="soft" />
                    </OrbitPressable>
                </View>
            </OrbitPressable>
            {showDivider ? <View style={{ height: 1, marginLeft: o.space[3] + slot + o.space[3], backgroundColor: o.colors.hairline }} /> : null}
        </View>
    );
}
