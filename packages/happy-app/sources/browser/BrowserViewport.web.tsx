import * as React from 'react';
import { View } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import type { BrowserPasteContent } from '@slopus/happy-wire';

import { BrowserPaneClient, type BrowserFrame } from './browserClient';
import { createFramePainter } from './framePainter';
import { bindWebViewportInput } from './web-viewport-input';
import { frameLayout } from './frame-layout';

const RESIZE_DEBOUNCE_MS = 180;

export function BrowserViewport({ client, onCopy, onPaste, onError }: { client: BrowserPaneClient; onCopy: () => void; onPaste: (content: BrowserPasteContent | Promise<BrowserPasteContent>) => void; onError: (error: string) => void }) {
    const { theme } = useUnistyles();
    const hostRef = React.useRef<View>(null);
    const copyRef = React.useRef(onCopy);
    copyRef.current = onCopy;
    const pasteRef = React.useRef(onPaste);
    const errorRef = React.useRef(onError);
    pasteRef.current = onPaste;
    errorRef.current = onError;
    const bridgeSize = theme.browser.clipboardBridgeSize;
    const bridgeFontSize = theme.typography.size.callout;

    React.useEffect(() => {
        const host = hostRef.current as unknown as HTMLElement | null;
        if (!host) return;
        let disposed = false;
        let frameSize = { width: 0, height: 0 };
        const canvas = document.createElement('canvas');
        canvas.setAttribute('aria-label', 'Shared browser page');
        canvas.setAttribute('role', 'application');
        canvas.setAttribute('data-remote-browser', 'true');
        canvas.tabIndex = 0;
        Object.assign(canvas.style, { position: 'absolute', display: 'block', width: '100%', height: '100%', touchAction: 'none', outline: 'none' });
        host.appendChild(canvas);
        const layoutFrame = () => {
            if (!frameSize.width || !frameSize.height) return;
            const rect = host.getBoundingClientRect();
            const layout = frameLayout(rect, frameSize, window.devicePixelRatio);
            Object.assign(canvas.style, { width: `${layout.width}px`, height: `${layout.height}px`, left: `${layout.left}px`, top: `${layout.top}px` });
        };
        const setFrameSize = (size: { width: number; height: number }) => {
            if (size.width === frameSize.width && size.height === frameSize.height) return;
            frameSize = { width: size.width, height: size.height };
            canvas.dataset.pageWidth = String(size.width);
            canvas.dataset.pageHeight = String(size.height);
            layoutFrame();
        };
        const keyboardTarget = document.createElement('textarea');
        keyboardTarget.setAttribute('aria-label', 'Shared browser keyboard');
        keyboardTarget.setAttribute('data-remote-browser', 'true');
        keyboardTarget.setAttribute('autocomplete', 'off');
        keyboardTarget.setAttribute('autocorrect', 'off');
        keyboardTarget.autocapitalize = 'off';
        keyboardTarget.spellcheck = false;
        keyboardTarget.inputMode = 'none';
        keyboardTarget.tabIndex = -1;
        Object.assign(keyboardTarget.style, { position: 'absolute', top: '0', left: '0', width: `${bridgeSize}px`, height: `${bridgeSize}px`, opacity: '0', pointerEvents: 'none', fontSize: `${bridgeFontSize}px` });
        host.appendChild(keyboardTarget);
        const context = canvas.getContext('2d');
        const draw = (bitmap: ImageBitmap, size?: { width: number; height: number }) => {
            if (!disposed) {
                if (canvas.width !== bitmap.width) canvas.width = bitmap.width;
                if (canvas.height !== bitmap.height) canvas.height = bitmap.height;
                context?.drawImage(bitmap, 0, 0);
                if (size) setFrameSize(size);
            }
            bitmap.close();
        };
        let decoding = false;
        let pending: BrowserFrame | null = null;
        let latestFrame: BrowserFrame | null = null;
        const decode = async (frame: BrowserFrame) => {
            decoding = true;
            const blob = new Blob([frame.jpeg as unknown as BlobPart], { type: 'image/jpeg' });
            try {
                if (typeof createImageBitmap === 'function') draw(await createImageBitmap(blob), frame);
                else {
                    const url = URL.createObjectURL(blob);
                    try {
                        const image = new window.Image();
                        image.src = url;
                        await image.decode();
                        if (!disposed) {
                            canvas.width = image.naturalWidth;
                            canvas.height = image.naturalHeight;
                            context?.drawImage(image, 0, 0);
                            setFrameSize(frame);
                        }
                    } finally { URL.revokeObjectURL(url); }
                }
            } catch {  }
            decoding = false;
            if (pending && !disposed) { const next = pending; pending = null; void decode(next); }
        };
        const paintInline = (frame: BrowserFrame) => {
            if (decoding) pending = frame;
            else void decode(frame);
        };
        const painter = createFramePainter(draw, (jpeg, size) => {
            if (size) paintInline({ jpeg: new Uint8Array(jpeg), ...size });
        }, () => {
            if (latestFrame && !disposed) paintInline(latestFrame);
        });
        client.attachFrameSink((frame) => {
            latestFrame = frame;
            if (painter) painter.paint(frame.jpeg.slice().buffer as ArrayBuffer, { width: frame.width, height: frame.height });
            else paintInline(frame);
        });
        const unbind = bindWebViewportInput(canvas, {
            frameSize: () => frameSize,
            send: (event) => client.sendInput(event),
            copy: () => copyRef.current(),
            keyboardTarget,
            paste: (content) => pasteRef.current(content),
            error: (error) => errorRef.current(error),
        });
        let resizeTimer: ReturnType<typeof setTimeout> | undefined;
        const report = () => {
            const rect = host.getBoundingClientRect();
            client.setPaneSize(rect.width, rect.height);
        };
        const observer = new ResizeObserver(() => {
            layoutFrame();
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(report, RESIZE_DEBOUNCE_MS);
        });
        observer.observe(host);
        report();
        return () => {
            disposed = true;
            pending = null;
            latestFrame = null;
            clearTimeout(resizeTimer);
            observer.disconnect();
            unbind();
            client.attachFrameSink(null);
            painter?.dispose();
            canvas.remove();
            keyboardTarget.remove();
        };
    }, [client, bridgeSize, bridgeFontSize]);

    return <View ref={hostRef} style={styles.viewport} />;
}

const styles = StyleSheet.create((theme) => ({
    viewport: { flex: 1, minHeight: 0, overflow: 'hidden', backgroundColor: theme.colors.surfaceBase },
}));
