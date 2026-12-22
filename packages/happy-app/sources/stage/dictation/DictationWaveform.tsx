import * as React from 'react';
import { Animated, View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

import { readBars } from '@/realtime/voiceAudioLevels';
import { smooth } from '@/realtime/voiceVisualState';

import { PANEL_BARS } from './panelState';

const MIN_SCALE = 0.06;
const GAIN = 3;

export const DictationWaveform = React.memo(function DictationWaveform({ height, live }: { height: number; live: boolean }) {
    const { theme } = useUnistyles();
    const c = theme.orbit.colors;
    const values = React.useRef(Array.from({ length: PANEL_BARS }, () => new Animated.Value(MIN_SCALE))).current;
    const smoothed = React.useRef<number[]>(new Array(PANEL_BARS).fill(MIN_SCALE)).current;

    React.useEffect(() => {
        if (!live) {
            for (let i = 0; i < PANEL_BARS; i++) {
                smoothed[i] = MIN_SCALE;
                values[i].setValue(MIN_SCALE);
            }
            return;
        }
        let raf = 0;
        const tick = () => {
            const bars = readBars(PANEL_BARS).user;
            for (let i = 0; i < PANEL_BARS; i++) {
                const target = MIN_SCALE + Math.min(1, (bars[i] ?? 0) * GAIN) * (1 - MIN_SCALE);
                smoothed[i] = smooth(smoothed[i], target);
                values[i].setValue(smoothed[i]);
            }
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [live, values, smoothed]);

    return (
        <View style={{ height, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.orbit.space[1] }} accessibilityLabel="Microphone level">
            {values.map((v, i) => (
                <Animated.View
                    key={i}
                    style={{
                        flex: 1, maxWidth: 8, height,
                        borderRadius: theme.orbit.radius.round,
                        backgroundColor: c.core,
                        transform: [{ scaleY: v }],
                    }}
                />
            ))}
        </View>
    );
});
