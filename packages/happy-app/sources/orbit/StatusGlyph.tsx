import * as React from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';
import { useBreathe } from './motion';
import { statusLabel, type StatusState } from './status';
import { OrbitText, type OrbitTone } from './Text';

export { statusLabel };
export type { StatusState };

export function StatusGlyph({ state, size }: { state: StatusState; size?: number }) {
    const { theme } = useUnistyles();
    const c = theme.orbit.colors;
    const s = size ?? theme.orbit.size.glyph;
    const breathe = useBreathe(state === 'working');
    const box = { width: s, height: s, alignItems: 'center', justifyContent: 'center' } as const;
    const round = theme.orbit.radius.round;

    switch (state) {
        case 'needsYou':
            return (
                <View style={[box, { borderRadius: round, borderWidth: 2, borderColor: c.needsYou, backgroundColor: c.needsYouMuted }]}>
                    <View style={{ width: Math.max(2, Math.round(s * 0.25)), height: Math.max(2, Math.round(s * 0.25)), borderRadius: round, backgroundColor: c.needsYou }} />
                </View>
            );
        case 'working': {
            const glow = Math.round(s * 1.8);
            return (
                <View style={box}>
                    <View style={{ position: 'absolute', width: glow, height: glow, borderRadius: round, backgroundColor: c.coreGlow }} />
                    <Animated.View style={[{ width: s, height: s, borderRadius: round, backgroundColor: c.core }, breathe]} />
                </View>
            );
        }
        case 'ready':
            return <View style={[box, { borderRadius: round, borderWidth: 1.5, borderColor: c.off }]} />;
        case 'readyUnread':
            return <View style={[box, { borderRadius: round, borderWidth: 1.5, borderColor: c.ready }]} />;
        case 'off':
            return (
                <View style={box}>
                    <View style={{ width: s, height: 2, borderRadius: 1, backgroundColor: c.off }} />
                </View>
            );
    }
}

const TONES: Record<StatusState, OrbitTone> = {
    needsYou: 'needsYou', working: 'core', ready: 'soft', readyUnread: 'ready', off: 'faint',
};

export function StatusWord({ state }: { state: StatusState }) {
    return (
        <OrbitText variant="label" tone={TONES[state]} weight={state === 'needsYou' ? 'semibold' : 'regular'} numberOfLines={1}>
            {statusLabel(state)}
        </OrbitText>
    );
}

export function StatusRow({ state, size }: { state: StatusState; size?: number }) {
    const { theme } = useUnistyles();
    const gap = (theme.orbit.space[1] + theme.orbit.space[2]) / 2;
    return (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap }}>
            <StatusGlyph state={state} size={size} />
            <StatusWord state={state} />
        </View>
    );
}
