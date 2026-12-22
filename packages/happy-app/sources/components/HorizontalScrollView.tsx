import * as React from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, Platform, ScrollView, ScrollViewProps, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useUnistyles } from 'react-native-unistyles';
import { hiddenEdges } from './scrollEdges';

// Gesture-locked horizontal wheel scroll.
//
// The first wheel event of a trackpad gesture decides the axis: if horizontal
// movement clearly dominates (|deltaX| > |deltaY| * 2, min 3px) we lock to
// horizontal and drive scrollLeft ourselves; otherwise we lock to vertical and
// let every subsequent event pass through to the page. The lock resets after
// 150ms of idle (gesture ended). This avoids the two failure modes of pure
// per-event detection: slow vertical scrolls leaking tiny deltaX that gets
// misclassified, and fast diagonal swipes flickering between axes.
//
// Shift + wheel always converts vertical to horizontal (mouse wheel users).
// At scroll boundaries the event passes through so the page can scroll.
function useHorizontalWheelScroll() {
    const ref = React.useRef<ScrollView>(null);
    React.useEffect(() => {
        if (Platform.OS !== 'web' || !ref.current) return;
        const node = (ref.current as any)?.getScrollableNode?.() ?? (ref.current as any);
        if (!node || !node.addEventListener) return;
        node.classList?.add('happy-hscroll');

        let gestureAxis: 'h' | 'v' | null = null;
        let gestureTimer = 0;

        const handler = (e: WheelEvent) => {
            const el = node as HTMLElement;
            const maxScroll = el.scrollWidth - el.clientWidth;
            if (maxScroll <= 0) return;

            // Shift + wheel: convert vertical wheel to horizontal scroll.
            if (e.shiftKey && e.deltaY !== 0) {
                e.preventDefault();
                e.stopPropagation();
                el.scrollLeft += e.deltaY;
                return;
            }

            // Reset gesture lock after 150ms idle.
            window.clearTimeout(gestureTimer);
            gestureTimer = window.setTimeout(() => { gestureAxis = null; }, 150);

            // Decide axis on the first event of the gesture.
            if (gestureAxis === null) {
                const absX = Math.abs(e.deltaX);
                const absY = Math.abs(e.deltaY);
                gestureAxis = (absX > absY * 2 && absX > 3) ? 'h' : 'v';
            }

            if (gestureAxis === 'v') return;

            // Horizontal-locked: scroll the element, unless at boundary.
            const atStart = el.scrollLeft <= 0 && e.deltaX < 0;
            const atEnd = el.scrollLeft >= maxScroll - 1 && e.deltaX > 0;
            if (atStart || atEnd) return;

            e.preventDefault();
            e.stopPropagation();
            el.scrollLeft += e.deltaX;
        };
        node.addEventListener('wheel', handler, { passive: false });
        return () => {
            node.removeEventListener('wheel', handler);
            window.clearTimeout(gestureTimer);
        };
    }, []);
    return ref;
}

const EDGE_WIDTH = 28;

type Props = Omit<ScrollViewProps, 'horizontal'>;

export function HorizontalScrollView(props: Props) {
    const {
        showsHorizontalScrollIndicator = true,
        nestedScrollEnabled = true,
        style,
        onScroll,
        onLayout,
        onContentSizeChange,
        ...rest
    } = props;
    const { theme } = useUnistyles();
    const ref = useHorizontalWheelScroll();
    const geometry = React.useRef({ offsetX: 0, viewportWidth: 0, contentWidth: 0 });
    const [edges, setEdges] = React.useState({ left: false, right: false });

    const refresh = React.useCallback(() => {
        const { offsetX, viewportWidth, contentWidth } = geometry.current;
        const next = hiddenEdges(offsetX, viewportWidth, contentWidth);
        setEdges((prev) => (prev.left === next.left && prev.right === next.right ? prev : next));
    }, []);

    const handleScroll = React.useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
        geometry.current.offsetX = e.nativeEvent.contentOffset.x;
        refresh();
        onScroll?.(e);
    }, [onScroll, refresh]);

    const shadow = theme.dark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(0, 0, 0, 0.12)';

    return (
        <View style={style}>
            <ScrollView
                ref={ref}
                style={styles.noGrow}
                horizontal
                showsHorizontalScrollIndicator={showsHorizontalScrollIndicator}
                nestedScrollEnabled={nestedScrollEnabled}
                scrollEventThrottle={16}
                onScroll={handleScroll}
                onLayout={(e) => {
                    geometry.current.viewportWidth = e.nativeEvent.layout.width;
                    refresh();
                    onLayout?.(e);
                }}
                onContentSizeChange={(w, h) => {
                    geometry.current.contentWidth = w;
                    refresh();
                    onContentSizeChange?.(w, h);
                }}
                {...rest}
            />
            {edges.left && (
                <LinearGradient
                    pointerEvents="none"
                    colors={[shadow, 'transparent']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={[styles.edge, styles.edgeLeft]}
                />
            )}
            {edges.right && (
                <LinearGradient
                    pointerEvents="none"
                    colors={['transparent', shadow]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={[styles.edge, styles.edgeRight]}
                />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    noGrow: { flexGrow: 0, flexShrink: 1 },
    edge: {
        position: 'absolute',
        top: 0,
        bottom: 0,
        width: EDGE_WIDTH,
    },
    edgeLeft: { left: 0 },
    edgeRight: { right: 0 },
});
