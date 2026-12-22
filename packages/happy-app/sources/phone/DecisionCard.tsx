import * as React from 'react';
import { ScrollView, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';

import { Glass, haptic, OrbitButton, OrbitIcon, OrbitPressable, OrbitText, StatusGlyph, StatusRow, exitTiming, moveTiming, type StatusState } from '@/orbit';
import { t } from '@/text';
import { canSwipeAllow } from './toolClass';
import { clampSwipeFor, pastAllowThreshold, pastDismissThreshold, swipeFractionAbs, swipeOutcomeFor, SWIPE_ALLOW_FRACTION, SWIPE_RETURN_SPRING } from './swipe';

export interface DecisionCardProps {
    name: string;
    project: string;
    state: StatusState;
    tool: string | null;
    detail: string;
    description?: string;
    outcome?: string;
    onDismiss?: () => void;
    canDecide: boolean;
    onOpen: () => void;
    onAllow: () => Promise<boolean>;
    onDeny: () => Promise<boolean>;
}

const DETAIL_MAX_HEIGHT = 12 * 18 + 16;

export function DecisionCard({ name, project, state, tool, detail, description, outcome, onDismiss, canDecide, onOpen, onAllow, onDeny }: DecisionCardProps) {
    const { theme } = useUnistyles();
    const c = theme.orbit.colors;
    const s = theme.orbit.space;

    const swipeable = canDecide && canSwipeAllow(tool, detail);
    const x = useSharedValue(0);
    const width = useSharedValue(0);
    const crossed = useSharedValue(0);
    const crossedLeft = useSharedValue(0);
    const dirs = React.useMemo(() => ({ right: swipeable, left: !!onDismiss }), [swipeable, onDismiss]);
    const [busy, setBusy] = React.useState<'allow' | 'deny' | null>(null);

    const springBack = React.useCallback(() => {
        x.value = withSpring(0, SWIPE_RETURN_SPRING);
        crossed.value = 0;
        crossedLeft.value = 0;
    }, [x, crossed, crossedLeft]);

    const dismiss = React.useCallback(() => {
        haptic('confirm');
        x.value = withTiming(-width.value, moveTiming(), (finished) => {
            if (finished && onDismiss) runOnJS(onDismiss)();
        });
    }, [onDismiss, width, x]);

    const run = React.useCallback(async (which: 'allow' | 'deny', swiped: boolean) => {
        setBusy(which);
        if (swiped) {
            haptic('confirm');
            x.value = withTiming(width.value, exitTiming());
        }
        const ok = await (which === 'allow' ? onAllow() : onDeny());
        setBusy(null);
        if (!ok) {
            haptic('refuse');
            springBack();
        }
    }, [onAllow, onDeny, springBack, width, x]);

    const pan = Gesture.Pan()
        .enabled((dirs.right || dirs.left) && busy === null)
        .activeOffsetX([dirs.left ? -12 : -10000, dirs.right ? 12 : 10000])
        .failOffsetY([-12, 12])
        .onUpdate((e) => {
            x.value = clampSwipeFor(e.translationX, dirs);
            const past = dirs.right && pastAllowThreshold(e.translationX, width.value);
            const pastL = dirs.left && pastDismissThreshold(e.translationX, width.value);
            if (past !== (crossed.value === 1)) {
                crossed.value = past ? 1 : 0;
                if (past) runOnJS(haptic)('threshold');
            }
            if (pastL !== (crossedLeft.value === 1)) {
                crossedLeft.value = pastL ? 1 : 0;
                if (pastL) runOnJS(haptic)('threshold');
            }
        })
        .onEnd((e) => {
            const outcome = swipeOutcomeFor(e.translationX, width.value, dirs);
            if (outcome === 'allow') {
                runOnJS(run)('allow', true);
            } else if (outcome === 'dismiss') {
                runOnJS(dismiss)();
            } else {
                x.value = withSpring(0, SWIPE_RETURN_SPRING);
                crossed.value = 0;
                crossedLeft.value = 0;
            }
        });

    const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
    const tint = useAnimatedStyle(() => ({ opacity: withTiming(crossed.value, { duration: theme.orbit.motion.duration.tap }) }));
    const tintLeft = useAnimatedStyle(() => ({ opacity: withTiming(crossedLeft.value, { duration: theme.orbit.motion.duration.tap }) }));
    const reveal = useAnimatedStyle(() => ({
        opacity: x.value > 0 ? Math.min(1, swipeFractionAbs(x.value, width.value) / SWIPE_ALLOW_FRACTION) : 0,
    }));
    const revealLeft = useAnimatedStyle(() => ({
        opacity: x.value < 0 ? Math.min(1, swipeFractionAbs(x.value, width.value) / SWIPE_ALLOW_FRACTION) : 0,
    }));

    const onLayout = (e: LayoutChangeEvent) => { width.value = e.nativeEvent.layout.width; };

    return (
        <View onLayout={onLayout} style={{ justifyContent: 'center' }}>
            <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: s[4] }, reveal]}>
                <OrbitIcon name="allow" size={theme.orbit.size.icon + 6} tone="core" />
            </Animated.View>
            <Animated.View pointerEvents="none" style={[{ position: 'absolute', right: s[4] }, revealLeft]}>
                <OrbitIcon name="close" size={theme.orbit.size.icon + 6} tone="danger" />
            </Animated.View>
            <GestureDetector gesture={pan}>
                <Animated.View style={slide}>
                    <OrbitPressable onPress={onOpen} accessibilityLabel={name} style={{ borderRadius: theme.orbit.radius.float }}>
                        <Glass radius="float">
                            <Animated.View
                                pointerEvents="none"
                                style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: c.coreMuted }, tint]}
                            />
                            <Animated.View
                                pointerEvents="none"
                                style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: c.dangerMuted }, tintLeft]}
                            />
                            <View style={{ padding: canDecide ? s[4] : s[3], gap: canDecide ? s[2] : s[1] }}>
                                {canDecide ? (
                                    <>
                                        <StatusRow state={state} />
                                        <View style={{ gap: 2 }}>
                                            <OrbitText variant="head" weight="semibold" numberOfLines={1}>{name}</OrbitText>
                                            {project ? <OrbitText variant="label" tone="soft" numberOfLines={1}>{project}</OrbitText> : null}
                                        </View>
                                    </>
                                ) : (
                                    <>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: s[2] }}>
                                            <StatusGlyph state={state} />
                                            <OrbitText variant="label" tone={state === 'needsYou' ? 'needsYou' : 'ready'} weight="semibold" numberOfLines={1}>
                                                {state === 'needsYou' ? t('phone.waitingOnYou') : t('phone.done')}
                                            </OrbitText>
                                            {project ? <OrbitText variant="label" tone="faint" numberOfLines={1} style={{ flexShrink: 1 }}>· {project}</OrbitText> : null}
                                        </View>
                                        <OrbitText variant="body" weight="semibold" numberOfLines={1}>{name}</OrbitText>
                                    </>
                                )}
                                {canDecide && tool ? (
                                    <View style={{ gap: s[2] }}>
                                        <OrbitText variant="body">
                                            {t('phone.allow')}{' '}
                                            <OrbitText variant="mono" tone="ink">{tool}</OrbitText>
                                        </OrbitText>
                                        {detail ? (
                                            <View style={{ backgroundColor: c.raised, borderRadius: theme.orbit.radius.control, maxHeight: DETAIL_MAX_HEIGHT }}>
                                                <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: s[3], paddingVertical: s[2] }}>
                                                    <OrbitText variant="mono" selectable>{detail}</OrbitText>
                                                </ScrollView>
                                            </View>
                                        ) : null}
                                        {description ? <OrbitText variant="label" tone="soft">{description}</OrbitText> : null}
                                    </View>
                                ) : (
                                    <OrbitText variant="body" tone={outcome ? undefined : 'soft'} numberOfLines={2}>
                                        {canDecide ? t('phone.waitingOnYou') : state === 'needsYou' ? t('phone.waitingOnYou') : outcome || t('phone.finishedTapToRead')}
                                    </OrbitText>
                                )}
                                {canDecide ? (
                                    <View style={{ flexDirection: 'row', gap: s[2], marginTop: s[1] }}>
                                        <View style={{ flex: 1 }}>
                                            <OrbitButton
                                                variant="secondary" size="lg" label={t('phone.deny')} haptic="refuse"
                                                disabled={busy !== null} loading={busy === 'deny'}
                                                onPress={() => { void run('deny', false); }}
                                            />
                                        </View>
                                        <View style={{ flex: 1 }}>
                                            <OrbitButton
                                                variant="primary" size="lg" label={t('phone.allow')} haptic="confirm"
                                                disabled={busy !== null} loading={busy === 'allow'}
                                                onPress={() => { void run('allow', false); }}
                                            />
                                        </View>
                                    </View>
                                ) : null}
                            </View>
                        </Glass>
                    </OrbitPressable>
                </Animated.View>
            </GestureDetector>
        </View>
    );
}
