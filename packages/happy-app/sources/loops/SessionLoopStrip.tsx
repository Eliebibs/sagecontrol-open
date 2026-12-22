import * as React from 'react';
import { PressableSurface } from '@/components/PressableSurface';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useUnistyles } from 'react-native-unistyles';

import { cancelLoop, pauseLoop, resumeLoop } from './loopControl';
import { loopStatusText, truncatePrompt } from './loopFormat';
import { startLoopsSync } from './loopsSync';
import { useSessionLoops, type Loop } from './loopsStore';
import { useNow } from './useNow';

function LoopBar({ loop, now }: { loop: Loop; now: number }) {
    const { theme } = useUnistyles();
    const [expanded, setExpanded] = React.useState(false);
    const isPaused = loop.state === 'paused';
    const canToggle = loop.state === 'armed' || loop.state === 'paused';
    const status = loopStatusText(loop, now);

    return (
        <View
            style={{
                backgroundColor: theme.colors.surfaceHigh,
                borderColor: theme.colors.divider,
                borderWidth: 1,
                borderRadius: 14,
                paddingHorizontal: 12,
                paddingVertical: 10,
                marginBottom: 8,
            }}
        >
        <PressableSurface
            accessibilityLabel={`Loop ${loop.name}`}
            accessibilityRole="button"
            onPress={() => setExpanded((v) => !v)}
            noScale
            style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
            }}
        >
            <Ionicons name="repeat-outline" size={18} color={theme.colors.textSecondary} />
            <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text
                        style={{ color: theme.colors.text, fontSize: 13, lineHeight: 17, fontWeight: '600', flexShrink: 1 }}
                        numberOfLines={1}
                    >
                        {loop.name}
                    </Text>
                    <Text
                        style={{ color: theme.colors.textSecondary, fontSize: 12, lineHeight: 16 }}
                        numberOfLines={1}
                        accessibilityLabel={`Loop ${loop.name} status`}
                    >
                        {status}
                    </Text>
                </View>
                {!expanded && (
                    <Text
                        style={{ color: theme.colors.textSecondary, fontSize: 12, lineHeight: 16, marginTop: 1 }}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                    >
                        {truncatePrompt(loop.prompt, 80)}
                    </Text>
                )}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                {canToggle && (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={isPaused ? 'Resume loop' : 'Pause loop'}
                        onPress={() => (isPaused ? resumeLoop(loop) : pauseLoop(loop))}
                        hitSlop={8}
                        style={({ pressed }) => ({
                            width: 30, height: 30, borderRadius: 15,
                            alignItems: 'center', justifyContent: 'center',
                            backgroundColor: pressed ? theme.colors.surfacePressed : 'transparent',
                        })}
                    >
                        <Ionicons
                            name={isPaused ? 'play-outline' : 'pause-outline'}
                            size={16}
                            color={theme.colors.button.secondary.tint}
                        />
                    </Pressable>
                )}
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Cancel loop"
                    onPress={() => cancelLoop(loop)}
                    hitSlop={8}
                    style={({ pressed }) => ({
                        width: 30, height: 30, borderRadius: 15,
                        alignItems: 'center', justifyContent: 'center',
                        backgroundColor: pressed ? theme.colors.surfacePressed : 'transparent',
                    })}
                >
                    <Ionicons name="trash-outline" size={16} color={theme.colors.button.secondary.tint} />
                </Pressable>
            </View>
        </PressableSurface>
        {expanded && (
            <ScrollView
                style={{ maxHeight: 240, marginTop: 8 }}
                nestedScrollEnabled
                accessibilityLabel={`Loop ${loop.name} prompt`}
            >
                <Text
                    selectable
                    style={{ color: theme.colors.textSecondary, fontSize: 12, lineHeight: 17 }}
                >
                    {loop.prompt}
                </Text>
            </ScrollView>
        )}
        </View>
    );
}

function LoopSummary({ loops, now }: { loops: Loop[]; now: number }) {
    const { theme } = useUnistyles();
    const [expanded, setExpanded] = React.useState(false);
    const armed = loops.filter((l) => l.state === 'armed');
    let soonest: Loop | null = null;
    for (const l of armed) {
        if (!l.nextFireAt) continue;
        if (!soonest || !soonest.nextFireAt || Date.parse(l.nextFireAt) < Date.parse(soonest.nextFireAt)) {
            soonest = l;
        }
    }

    return (
        <View style={{ marginBottom: 8 }}>
            <PressableSurface
                accessibilityLabel={`${loops.length} loops`}
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                onPress={() => setExpanded((v) => !v)}
                noScale
                restColor={theme.colors.surfaceHigh}
                style={{
                    borderColor: theme.colors.divider,
                    borderWidth: 1,
                    borderRadius: 14,
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                }}
            >
                <Ionicons name="repeat-outline" size={18} color={theme.colors.textSecondary} />
                <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text
                        style={{ color: theme.colors.text, fontSize: 13, lineHeight: 17, fontWeight: '600', flexShrink: 1 }}
                        numberOfLines={1}
                    >
                        {`${loops.length} loops`}
                    </Text>
                    <Text
                        style={{ color: theme.colors.textSecondary, fontSize: 12, lineHeight: 16 }}
                        numberOfLines={1}
                    >
                        {soonest ? loopStatusText(soonest, now) : ''}
                    </Text>
                </View>
                <Ionicons
                    name={expanded ? 'chevron-down-outline' : 'chevron-up-outline'}
                    size={16}
                    color={theme.colors.textSecondary}
                />
            </PressableSurface>
            {expanded && (
                <ScrollView
                    style={{ maxHeight: 240, marginTop: 8 }}
                    nestedScrollEnabled
                    accessibilityLabel="Session loops list"
                >
                    {loops.map((loop) => <LoopBar key={loop.id} loop={loop} now={now} />)}
                </ScrollView>
            )}
        </View>
    );
}

export function SessionLoopStrip({ sessionId }: { sessionId: string }) {
    React.useEffect(() => { startLoopsSync(); }, []);
    const loops = useSessionLoops(sessionId);
    const now = useNow(loops.length > 0);
    if (loops.length === 0) return null;
    if (loops.length === 1) {
        return <LoopBar loop={loops[0]} now={now} />;
    }
    return <LoopSummary loops={loops} now={now} />;
}
