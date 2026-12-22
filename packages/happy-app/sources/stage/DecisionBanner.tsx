import * as React from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';

import { Glass, OrbitButton, OrbitText, StatusGlyph } from '@/orbit';
import { useFleetAttention } from '@/components/fleetAttention';
import { collectLeaves } from '@/panes/paneTree';
import { focusSession } from '@/panes/commands';
import { usePanesStore } from '@/panes/panesStore';
import { t } from '@/text';

export function DecisionBanner() {
    const { theme } = useUnistyles();
    const s = theme.orbit.space;
    const { needsYou } = useFleetAttention();
    const focusedSessionId = usePanesStore((st) => {
        const leaves = collectLeaves(st.root);
        return (leaves.find((l) => l.id === st.focusedLeafId) ?? leaves[0])?.sessionId ?? null;
    });

    const target = React.useMemo(() => {
        const blocked = needsYou.filter((e) => e.attention === 'blocked' && e.sessionId !== focusedSessionId);
        return blocked.length ? blocked[blocked.length - 1] : null;
    }, [needsYou, focusedSessionId]);

    if (!target) return null;
    return (
        <Animated.View
            entering={FadeIn.duration(theme.orbit.motion.duration.move)}
            exiting={FadeOut.duration(theme.orbit.motion.duration.move)}
            style={{ paddingHorizontal: s[3], paddingTop: s[2] }}
            testID="decision-banner"
        >
            <Glass radius="float" style={{ height: 40, paddingLeft: s[4], paddingRight: s[2], flexDirection: 'row', alignItems: 'center', gap: s[3] }}>
                <StatusGlyph state="needsYou" />
                <View style={{ flex: 1, minWidth: 0 }}>
                    <OrbitText variant="label" weight="semibold" numberOfLines={1}>{t('stage.banner.needsYou', { name: target.name })}</OrbitText>
                </View>
                <OrbitButton variant="quiet" size="sm" label={t('stage.banner.go')} onPress={() => { focusSession(target.sessionId); }} />
            </Glass>
        </Animated.View>
    );
}
