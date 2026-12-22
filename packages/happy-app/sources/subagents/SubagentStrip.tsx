import * as React from 'react';
import { PressableSurface } from '@/components/PressableSurface';
import { ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useUnistyles } from 'react-native-unistyles';
import { useSession, useSessionMessages } from '@/sync/storage';
import { useNow } from '@/loops/useNow';
import { detectRunningSubagents, oldestSubagentStartedAt, subagentDurationText, type RunningSubagent } from './subagentDetect';

function truncatePrompt(prompt: string, max: number): string {
    const oneLine = prompt.replace(/\s+/g, ' ').trim();
    return oneLine.length <= max ? oneLine : oneLine.slice(0, max - 1) + '…';
}

function SubagentBar({ subagent, now }: { subagent: RunningSubagent; now: number }) {
    const { theme } = useUnistyles();
    const [expanded, setExpanded] = React.useState(false);
    const title = subagent.description ?? subagent.name ?? 'Sub-agent';

    return (
        <View style={{ marginBottom: 8 }}>
        <PressableSurface
            accessibilityLabel={`Sub-agent ${subagent.name ?? title}`}
            accessibilityRole="button"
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
            <Ionicons name="git-branch-outline" size={18} color={theme.colors.textSecondary} />
            <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text
                        style={{ color: theme.colors.textSecondary, fontSize: 11, lineHeight: 15, fontWeight: '600', letterSpacing: 0.4, textTransform: 'uppercase' }}
                        numberOfLines={1}
                    >
                        Sub-agent
                    </Text>
                    <Text
                        style={{ color: theme.colors.text, fontSize: 13, lineHeight: 17, fontWeight: '600', flexShrink: 1 }}
                        numberOfLines={1}
                    >
                        {title}
                    </Text>
                    <Text
                        style={{ color: theme.colors.textSecondary, fontSize: 12, lineHeight: 16 }}
                        numberOfLines={1}
                        accessibilityLabel={`Sub-agent running for ${subagentDurationText(subagent.startedAt, now)}`}
                    >
                        {subagentDurationText(subagent.startedAt, now)}
                    </Text>
                </View>
                {subagent.prompt.length > 0 && !expanded && (
                    <Text
                        style={{ color: theme.colors.textSecondary, fontSize: 12, lineHeight: 16, marginTop: 1 }}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                    >
                        {truncatePrompt(subagent.prompt, 80)}
                    </Text>
                )}
            </View>
        </PressableSurface>
        {expanded && subagent.prompt.length > 0 && (
            <ScrollView
                style={{ maxHeight: 240, marginTop: 8 }}
                nestedScrollEnabled
                accessibilityLabel={`Sub-agent ${subagent.name ?? title} prompt`}
            >
                <Text
                    selectable
                    style={{ color: theme.colors.textSecondary, fontSize: 12, lineHeight: 17 }}
                >
                    {subagent.prompt}
                </Text>
            </ScrollView>
        )}
        </View>
    );
}

function SubagentSummary({ running, now }: { running: RunningSubagent[]; now: number }) {
    const { theme } = useUnistyles();
    const [expanded, setExpanded] = React.useState(false);
    const oldest = oldestSubagentStartedAt(running);

    return (
        <View style={{ marginBottom: 8 }}>
            <PressableSurface
                accessibilityLabel={`${running.length} sub-agents running`}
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
                <Ionicons name="git-branch-outline" size={18} color={theme.colors.textSecondary} />
                <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text
                        style={{ color: theme.colors.textSecondary, fontSize: 11, lineHeight: 15, fontWeight: '600', letterSpacing: 0.4, textTransform: 'uppercase' }}
                        numberOfLines={1}
                    >
                        Sub-agents
                    </Text>
                    <Text
                        style={{ color: theme.colors.text, fontSize: 13, lineHeight: 17, fontWeight: '600', flexShrink: 1 }}
                        numberOfLines={1}
                    >
                        {`${running.length} running`}
                    </Text>
                    <Text
                        style={{ color: theme.colors.textSecondary, fontSize: 12, lineHeight: 16 }}
                        numberOfLines={1}
                    >
                        {oldest !== null ? subagentDurationText(oldest, now) : ''}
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
                    accessibilityLabel="Running sub-agents list"
                >
                    {running.map((s) => (
                        <SubagentBar key={s.id} subagent={s} now={now} />
                    ))}
                </ScrollView>
            )}
        </View>
    );
}

export function SubagentStrip({ sessionId }: { sessionId: string }) {
    const { messages } = useSessionMessages(sessionId);
    const session = useSession(sessionId);
    const working = session?.thinking === true;
    const running = React.useMemo(() => detectRunningSubagents(messages, working), [messages, working]);
    const now = useNow(running.length > 0, 1000);

    if (running.length === 0) return null;
    return (
        <View accessibilityLabel="Running sub-agents">
            {running.length === 1
                ? <SubagentBar subagent={running[0]} now={now} />
                : <SubagentSummary running={running} now={now} />}
        </View>
    );
}
