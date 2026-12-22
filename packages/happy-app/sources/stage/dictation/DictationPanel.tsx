import * as React from 'react';
import { View } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';

import { OrbitButton, OrbitIcon, OrbitPressable, OrbitText, enterTiming, haptic } from '@/orbit';
import { t } from '@/text';

import { DictationWaveform } from './DictationWaveform';
import { PANEL_STOP_SIZE, type DictationPanelPhase } from './panelState';

export function DictationPanel({ phase, message, height, phone, onStop, onKeyboard, onDone }: {
    phase: DictationPanelPhase;
    message: string | null;
    height: number;
    phone: boolean;
    onStop: () => void;
    onKeyboard: () => void;
    onDone: () => void;
}) {
    const { theme } = useUnistyles();
    const c = theme.orbit.colors;
    const s = theme.orbit.space;
    const visible = phase !== 'hidden';
    const h = useSharedValue(0);
    const [shown, setShown] = React.useState<DictationPanelPhase>(phase);
    React.useEffect(() => { if (phase !== 'hidden') setShown(phase); }, [phase]);
    const [mounted, setMounted] = React.useState(visible);
    React.useEffect(() => {
        if (visible) setMounted(true);
        h.value = withTiming(visible ? height : 0, enterTiming(), (finished) => {
            if (finished && !visible) runOnJS(setMounted)(false);
        });
    }, [visible, height, h]);
    const style = useAnimatedStyle(() => ({ height: h.value, opacity: h.value > 0 ? 1 : 0 }));

    const failed = shown === 'failed';
    const waveHeight = phone ? Math.max(96, Math.min(160, height - 150)) : 40;

    return (
        <Animated.View
            pointerEvents={visible ? 'auto' : 'none'}
            accessibilityElementsHidden={!visible}
            importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
            aria-hidden={!visible}
            style={[{ overflow: 'hidden', width: '100%' }, style]}
        >
            {mounted ? (
            <View style={{ height, paddingHorizontal: s[4], paddingVertical: phone ? s[5] : s[3], alignItems: 'center', justifyContent: 'center', gap: phone ? s[5] : s[3] }}>
                {failed ? (
                    <>
                        <OrbitText variant="body" tone="danger" style={{ textAlign: 'center' }}>{message ?? ''}</OrbitText>
                        <OrbitButton variant="secondary" size="lg" label={t('stage.composer.dictationDone')} onPress={onDone} haptic="selection" />
                    </>
                ) : (
                    <>
                        <View style={{ width: '100%' }}>
                            <DictationWaveform height={waveHeight} live={shown === 'listening'} />
                        </View>
                        <View style={{ width: '100%', alignItems: 'center', justifyContent: 'center', height: PANEL_STOP_SIZE }}>
                            <OrbitPressable
                                onPress={onStop}
                                haptic="confirm"
                                accessibilityLabel={t('stage.composer.dictateStop')}
                                style={{
                                    width: PANEL_STOP_SIZE, height: PANEL_STOP_SIZE,
                                    borderRadius: theme.orbit.radius.round,
                                    backgroundColor: c.core,
                                    alignItems: 'center', justifyContent: 'center',
                                }}
                            >
                                <OrbitIcon name="stop" size={24} tone="onCore" />
                            </OrbitPressable>
                            {phone ? (
                                <View style={{ position: 'absolute', right: 0 }}>
                                    <OrbitButton variant="quiet" size="lg" label={t('stage.composer.dictationKeyboard')} onPress={onKeyboard} haptic="selection" />
                                </View>
                            ) : null}
                        </View>
                    </>
                )}
            </View>
            ) : null}
        </Animated.View>
    );
}
