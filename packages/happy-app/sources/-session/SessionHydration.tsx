import * as React from 'react';
import { View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import { RoundButton } from '@/components/RoundButton';
import { Skeleton } from '@/components/Skeleton';
import { Text } from '@/components/StyledText';
import { sync } from '@/sync/sync';
import { t } from '@/text';

const SKELETON_DELAY_MS = 150;
const MAX_AUTO_RETRIES = 3;
const backoffMs = (attempt: number) => 800 * 2 ** attempt;

const loadSessionRecord = (sessionId: string) => sync.loadSessionRecord(sessionId);

export function SessionHydration({
    sessionId,
    load = loadSessionRecord,
}: {
    sessionId: string;
    load?: (sessionId: string) => Promise<unknown>;
}) {
    const { theme } = useUnistyles();
    const [failures, setFailures] = React.useState(0);
    const [showSkeleton, setShowSkeleton] = React.useState(false);
    const [manualAttempt, retry] = React.useReducer((value: number) => value + 1, 0);

    React.useEffect(() => {
        const timer = setTimeout(() => setShowSkeleton(true), SKELETON_DELAY_MS);
        return () => clearTimeout(timer);
    }, []);

    React.useEffect(() => {
        let active = true;
        let timer: ReturnType<typeof setTimeout> | null = null;
        setFailures(0);
        const attempt = (n: number) => {
            void load(sessionId).then(() => {
                if (active) setFailures(0);
            }).catch(() => {
                if (!active) return;
                setFailures(n + 1);
                if (n + 1 < MAX_AUTO_RETRIES) timer = setTimeout(() => attempt(n + 1), backoffMs(n));
            });
        };
        attempt(0);
        return () => {
            active = false;
            if (timer) clearTimeout(timer);
        };
    }, [sessionId, manualAttempt, load]);

    const exhausted = failures >= MAX_AUTO_RETRIES;

    if (exhausted) {
        return (
            <View style={styles.center} accessibilityLabel={t('hydration.failed')}>
                <Text style={styles.errorText}>{t('hydration.failed')}</Text>
                <RoundButton
                    size="small"
                    display="secondary"
                    title={t('common.retry')}
                    onPress={retry}
                    accessibilityLabel={t('hydration.retryLabel')}
                />
            </View>
        );
    }

    if (!showSkeleton) return <View style={styles.center} />;

    const line = theme.typography.lineHeight.body - theme.spacing.xs;
    return (
        <Animated.View
            entering={FadeIn.duration(theme.motion.duration.base)}
            style={styles.skeleton}
            accessibilityLabel={t('common.loading')}
        >
            <View style={styles.userRow}>
                <Skeleton width="38%" height={line} />
            </View>
            {[0, 1].map((block) => (
                <View key={block} style={styles.agentBlock}>
                    <Skeleton width="92%" height={line} />
                    <Skeleton width="76%" height={line} />
                    <Skeleton width={block === 0 ? '58%' : '44%'} height={line} />
                </View>
            ))}
        </Animated.View>
    );
}

const styles = StyleSheet.create((theme) => ({
    center: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        gap: theme.spacing.md,
        padding: theme.spacing.lg,
    },
    errorText: {
        fontSize: theme.typography.size.small,
        lineHeight: theme.typography.lineHeight.small,
        color: theme.colors.textSecondary,
        textAlign: 'center',
    },
    skeleton: {
        flex: 1,
        width: '100%',
        maxWidth: theme.workspace.chatMaxWidth,
        alignSelf: 'center',
        justifyContent: 'flex-end',
        gap: theme.spacing.xl,
        paddingHorizontal: theme.spacing.xl,
        paddingBottom: theme.spacing.xxl,
    },
    userRow: {
        alignItems: 'flex-end',
    },
    agentBlock: {
        gap: theme.spacing.sm,
    },
}));
