import * as React from 'react';
import { Platform, View } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { OrbitIcon, OrbitIconButton, OrbitRow, OrbitText, haptic, moveTiming } from '@/orbit';
import { apiSocket } from '@/sync/apiSocket';
import type { Session } from '@/sync/storageTypes';
import { stripTimestampBlock } from '@/sync/timestampMessage';
import { t } from '@/text';

export type QueuedMessage = { id: string; text: string; createdAt: number };

export function queuedTitle(text: string): string {
    return stripTimestampBlock(text).split('\n').find((line) => line.trim().length > 0)?.trim() ?? text.trim();
}

export function QueuedStrip({ session, onEdit }: { session: Session; onEdit: (text: string) => void }) {
    const queued = (session.agentState?.queuedMessages ?? []) as QueuedMessage[];
    const [failed, setFailed] = React.useState<Set<string>>(() => new Set());
    const timers = React.useRef(new Set<ReturnType<typeof setTimeout>>());
    React.useEffect(() => {
        const live = timers.current;
        return () => { live.forEach(clearTimeout); live.clear(); };
    }, []);

    const flagFailed = React.useCallback((id: string) => {
        setFailed((prev) => new Set(prev).add(id));
        const timer = setTimeout(() => {
            timers.current.delete(timer);
            setFailed((prev) => { const next = new Set(prev); next.delete(id); return next; });
        }, 1500);
        timers.current.add(timer);
    }, []);

    const call = React.useCallback(async (method: 'queue-pull' | 'queue-remove', id: string) => {
        try {
            const res = await apiSocket.sessionRPC<{ ok: boolean; text?: string }, { id: string }>(session.id, method, { id });
            return res?.ok ? res : null;
        } catch {
            return null;
        }
    }, [session.id]);

    const pull = React.useCallback(async (id: string) => {
        haptic('selection');
        const res = await call('queue-pull', id);
        if (res && typeof res.text === 'string') onEdit(stripTimestampBlock(res.text));
        else flagFailed(id);
    }, [call, onEdit, flagFailed]);

    const drop = React.useCallback(async (id: string) => {
        haptic('refuse');
        if (!(await call('queue-remove', id))) flagFailed(id);
    }, [call, flagFailed]);

    if (queued.length === 0) return null;
    return (
        <Animated.View layout={LinearTransition.duration(moveTiming().duration as number)} style={styles.strip} testID="queued-strip">
            <OrbitText variant="micro" tone="faint" uppercase style={styles.label}>
                {t('session.queued.label', { count: queued.length })}
            </OrbitText>
            {queued.map((item) => (
                <QueuedRow key={item.id} item={item} failed={failed.has(item.id)} onPull={pull} onDrop={drop} />
            ))}
        </Animated.View>
    );
}

const QueuedRow = React.memo(function QueuedRow({ item, failed, onPull, onDrop }: {
    item: QueuedMessage;
    failed: boolean;
    onPull: (id: string) => void;
    onDrop: (id: string) => void;
}) {
    const { theme } = useUnistyles();
    const height = Platform.OS === 'web' ? theme.orbit.size.rowDesktop : 44;
    return (
        <View style={styles.rowWrap} testID={`queued-row-${item.id}`}>
            <View style={styles.rowMain}>
                <OrbitRow
                    height={height}
                    haptic={false}
                    leading={<OrbitIcon name="send" size={theme.orbit.size.iconSmall} tone="faint" />}
                    title={failed ? t('session.queued.failed') : queuedTitle(item.text)}
                    onPress={failed ? undefined : () => onPull(item.id)}
                />
            </View>
            {failed ? null : (
                <View style={styles.close}>
                    <OrbitIconButton icon="close" size="sm" tone="faint" haptic={false}
                        accessibilityLabel={t('session.queued.remove')} onPress={() => onDrop(item.id)} />
                </View>
            )}
        </View>
    );
});

const styles = StyleSheet.create((theme) => ({
    strip: { paddingHorizontal: theme.orbit.space[2], gap: theme.orbit.space[1] },
    rowWrap: { justifyContent: 'center' },
    rowMain: { flexGrow: 1 },
    close: { position: 'absolute', right: theme.orbit.space[2] },
    label: { paddingHorizontal: theme.orbit.space[2] },
}));
