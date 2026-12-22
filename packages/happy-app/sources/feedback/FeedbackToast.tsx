import * as React from 'react';
import { Animated, Text, Easing } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { subscribeFeedbackToast, type FeedbackToastMsg } from './feedbackController';

const HOLD_MS = 2600;

export function FeedbackToast() {
    const { theme } = useUnistyles();
    const [toast, setToast] = React.useState<FeedbackToastMsg | null>(null);
    const opacity = React.useRef(new Animated.Value(0)).current;
    const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

    React.useEffect(() => {
        const { duration, bezier } = theme.motion;
        const entrance = Easing.bezier(bezier.entrance[0], bezier.entrance[1], bezier.entrance[2], bezier.entrance[3]);
        const exit = Easing.bezier(bezier.exit[0], bezier.exit[1], bezier.exit[2], bezier.exit[3]);
        return subscribeFeedbackToast((msg) => {
            setToast(msg);
            if (timer.current) clearTimeout(timer.current);
            opacity.stopAnimation();
            Animated.timing(opacity, {
                toValue: 1,
                duration: duration.fast,
                easing: entrance,
                useNativeDriver: true,
            }).start();
            timer.current = setTimeout(() => {
                Animated.timing(opacity, {
                    toValue: 0,
                    duration: duration.base,
                    easing: exit,
                    useNativeDriver: true,
                }).start(() => setToast(null));
            }, HOLD_MS);
        });
    }, [opacity, theme.motion]);

    React.useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

    if (!toast) return null;

    const toneStyle = (tone: FeedbackToastMsg['tone']) =>
        tone === 'success' ? styles.success : tone === 'queued' ? styles.queued : styles.error;

    return (
        <Animated.View
            pointerEvents="none"
            style={[styles.toast, toneStyle(toast.tone), { opacity }]}
            {...({ dataSet: { feedbackToast: toast.tone } } as any)}
        >
            <Text style={styles.text} numberOfLines={2}>{toast.message}</Text>
        </Animated.View>
    );
}

const styles = StyleSheet.create((theme) => ({
    toast: {
        position: 'absolute',
        bottom: '100%',
        left: theme.spacing.md,
        right: theme.spacing.md,
        marginBottom: theme.spacing.sm,
        paddingHorizontal: theme.spacing.md,
        paddingVertical: theme.spacing.sm,
        borderRadius: theme.radius.md,
        borderWidth: StyleSheet.hairlineWidth,
        backgroundColor: theme.colors.surfaceHighest,
        ...theme.elevation.medium,
    },
    success: {
        borderColor: theme.colors.accentBorder,
    },
    queued: {
        borderColor: theme.colors.warning,
    },
    error: {
        borderColor: theme.colors.danger,
    },
    text: {
        fontFamily: theme.typography.family.sansMedium,
        fontSize: theme.typography.size.footnote,
        lineHeight: theme.typography.lineHeight.footnote,
        letterSpacing: theme.typography.tracking.footnote,
        color: theme.colors.text,
    },
}));
