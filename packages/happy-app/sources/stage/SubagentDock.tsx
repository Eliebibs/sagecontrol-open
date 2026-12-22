import * as React from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useUnistyles } from 'react-native-unistyles';

import { Glass, OrbitPressable, OrbitText, StatusGlyph } from '@/orbit';
import { useSessionMessages } from '@/sync/storage';
import { useNow } from '@/loops/useNow';
import { t } from '@/text';
import { pickSubagents } from './subagentCards';

const CARD_MIN_WIDTH = 160;
const CARD_MAX_WIDTH = 240;

export function SubagentDock({ sessionId }: { sessionId: string }) {
    const { theme } = useUnistyles();
    const s = theme.orbit.space;
    const router = useRouter();
    const { messages } = useSessionMessages(sessionId);
    const labels = React.useMemo(() => ({
        task: t('tools.names.task'), done: t('phone.done'), failed: t('stage.composer.subagentFailed'),
    }), []);
    const hasRunning = React.useMemo(() => messages.some((m) => m.kind === 'tool-call' && (m.tool.name === 'Task' || m.tool.name === 'Agent') && m.tool.state === 'running'), [messages]);
    const now = useNow(hasRunning, 1000);
    const cards = React.useMemo(() => pickSubagents(messages, now, labels), [messages, now, labels]);
    if (cards.length === 0) return null;

    return (
        <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flexGrow: 0, flexShrink: 1, maxWidth: '40%' }}
            contentContainerStyle={{ gap: s[2], alignItems: 'stretch' }}
            accessibilityLabel={t('stage.composer.subagents')}
        >
            {cards.map((card) => (
                <OrbitPressable
                    key={card.id}
                    onPress={() => router.push(`/session/${sessionId}/message/${card.id}`)}
                    haptic="selection"
                    accessibilityLabel={card.title}
                    style={{ minWidth: CARD_MIN_WIDTH, maxWidth: CARD_MAX_WIDTH, borderRadius: theme.orbit.radius.control }}
                >
                    <Glass radius="card" style={{ flex: 1, paddingHorizontal: s[3], paddingVertical: s[2], justifyContent: 'center', gap: 2 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: s[2] }}>
                            <StatusGlyph state={card.state} />
                            <OrbitText variant="label" weight="semibold" numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>{card.title}</OrbitText>
                        </View>
                        <OrbitText variant="micro" tone={card.failed ? 'needsYou' : 'soft'} numberOfLines={1}>{card.detail}</OrbitText>
                    </Glass>
                </OrbitPressable>
            ))}
        </ScrollView>
    );
}
