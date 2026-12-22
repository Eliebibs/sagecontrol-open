import * as React from 'react';
import { View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { Image } from 'expo-image';
import { StyleSheet } from 'react-native-unistyles';
import type { BrowserPasteContent } from '@slopus/happy-wire';

import { encodeBase64 } from '@/encryption/base64';
import { BrowserPaneClient, type BrowserFrame } from './browserClient';
import { pagePoint, pageScale, TouchIntent } from './viewport-input';

const NATIVE_FRAME_INTERVAL_MS = 50;

export function BrowserViewport({ client }: { client: BrowserPaneClient; onCopy: () => void; onPaste: (content: BrowserPasteContent | Promise<BrowserPasteContent>) => void; onError: (error: string) => void }) {
    const [frame, setFrame] = React.useState<{ uri: string; width: number; height: number } | null>(null);
    const layout = React.useRef({ width: 0, height: 0 });
    const paintedSize = React.useRef({ width: 0, height: 0 });
    const touch = React.useRef(new TouchIntent()).current;

    React.useEffect(() => {
        let pending: BrowserFrame | null = null;
        let timer: ReturnType<typeof setTimeout> | null = null;
        let lastPaint = 0;
        const paint = () => {
            timer = null;
            if (!pending) return;
            const next = pending;
            pending = null;
            lastPaint = Date.now();
            setFrame({ uri: `data:image/jpeg;base64,${encodeBase64(next.jpeg)}`, width: next.width, height: next.height });
        };
        client.attachFrameSink((next) => {
            pending = next;
            if (timer) return;
            const delay = Math.max(0, NATIVE_FRAME_INTERVAL_MS - (Date.now() - lastPaint));
            if (!delay) paint();
            else timer = setTimeout(paint, delay);
        });
        return () => { client.attachFrameSink(null); if (timer) clearTimeout(timer); };
    }, [client]);

    const local = (event: GestureResponderEvent) => ({ x: event.nativeEvent.locationX, y: event.nativeEvent.locationY });
    const cancel = () => { touch.cancel(); client.sendInput({ kind: 'reset' }); };
    const onLayout = (event: LayoutChangeEvent) => {
        layout.current = event.nativeEvent.layout;
        client.setPaneSize(layout.current.width, layout.current.height);
    };

    return (
        <View style={styles.viewport} onLayout={onLayout} accessibilityLabel="Shared browser page"
            onStartShouldSetResponder={() => true}
            onResponderTerminationRequest={() => false}
            onResponderGrant={(event) => {
                const point = local(event);
                if (pagePoint(point, layout.current, paintedSize.current)) touch.begin(point);
            }}
            onResponderMove={(event) => {
                if (event.nativeEvent.touches.length !== 1) { cancel(); return; }
                const location = local(event);
                const delta = touch.move(location);
                const point = pagePoint(location, layout.current, paintedSize.current, true);
                if (!delta || !point) return;
                const scale = pageScale(layout.current, paintedSize.current);
                client.sendInput({ kind: 'mouse', type: 'mouseWheel', ...point, deltaX: delta.x / scale, deltaY: delta.y / scale });
            }}
            onResponderRelease={() => {
                const tap = touch.end();
                const point = tap && pagePoint(tap, layout.current, paintedSize.current);
                if (!point) return;
                client.sendInput({ kind: 'mouse', type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
                client.sendInput({ kind: 'mouse', type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
            }}
            onResponderTerminate={cancel}
        >
            {frame ? <Image source={frame.uri} style={styles.frame} contentFit="contain" cachePolicy="none"
                pointerEvents="none" onLoad={() => { paintedSize.current = { width: frame.width, height: frame.height }; }} /> : null}
        </View>
    );
}

const styles = StyleSheet.create((theme) => ({
    viewport: { flex: 1, minHeight: 0, overflow: 'hidden', backgroundColor: theme.colors.surfaceBase },
    frame: { width: '100%', height: '100%' },
}));
