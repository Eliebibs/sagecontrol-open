import * as React from 'react';
import { Platform, View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

import { OrbitIcon, OrbitIconButton, OrbitKbd, OrbitText } from '@/orbit';
import { closePaneAndStopSession } from '@/panes/closePane';
import { usePaneDragStore } from '@/panes/paneDragStore';
import { paneStyles as styles } from '@/panes/paneStyles';
import { t } from '@/text';

export interface PaneChrome {
    leafId: string;
    number: number | null;
    focused: boolean;
}

export function PaneGrip({ leafId }: { leafId: string }) {
    const { theme } = useUnistyles();
    const ref = React.useRef<View | null>(null);
    const dragging = usePaneDragStore((s) => s.dragging === leafId);

    React.useEffect(() => {
        if (Platform.OS !== 'web') return;
        const el = ref.current as unknown as HTMLElement | null;
        if (!el?.addEventListener) return;

        const onDown = (e: PointerEvent) => {
            usePaneDragStore.getState().startDrag(leafId, e.clientX, e.clientY);
            try { el.setPointerCapture(e.pointerId); } catch {  }
            e.preventDefault();
            e.stopPropagation();
        };
        const onMove = (e: PointerEvent) => {
            usePaneDragStore.getState().updateDrag(e.clientX, e.clientY);
        };
        const onUp = (e: PointerEvent) => {
            try { el.releasePointerCapture(e.pointerId); } catch {  }
            usePaneDragStore.getState().endDrag();
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') usePaneDragStore.getState().cancelDrag();
        };
        el.addEventListener('pointerdown', onDown);
        el.addEventListener('pointermove', onMove);
        el.addEventListener('pointerup', onUp);
        el.addEventListener('pointercancel', onUp);
        window.addEventListener('keydown', onKey);
        return () => {
            el.removeEventListener('pointerdown', onDown);
            el.removeEventListener('pointermove', onMove);
            el.removeEventListener('pointerup', onUp);
            el.removeEventListener('pointercancel', onUp);
            window.removeEventListener('keydown', onKey);
        };
    }, [leafId]);

    if (Platform.OS !== 'web') return null;
    return (
        <View
            ref={ref}
            style={[
                { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: theme.orbit.radius.control },
                { cursor: dragging ? 'grabbing' : 'grab' } as any,
                dragging && { backgroundColor: theme.orbit.colors.coreMuted },
            ]}
            accessibilityLabel={t('paneChrome.movePane')}
        >
            <OrbitIcon name="grip" size={theme.orbit.size.iconSmall} tone={dragging ? 'core' : 'soft'} />
        </View>
    );
}

export function PaneRow({ leafId, number, fallbackTitle }: {
    leafId: string;
    number: number | null;
    fallbackTitle?: string;
}) {
    return (
        <View style={styles.paneRow}>
            <PaneGrip leafId={leafId} />
            {number !== null && Platform.OS === 'web' ? <OrbitKbd>{String(number)}</OrbitKbd> : null}
            <View style={styles.paneRowName}>
                <OrbitText variant="label" weight="semibold" tone="soft" numberOfLines={1}>{fallbackTitle ?? ''}</OrbitText>
            </View>
            <OrbitIconButton icon="close" size="sm" accessibilityLabel={t('paneChrome.closePane')} onPress={() => closePaneAndStopSession(leafId)} />
        </View>
    );
}
