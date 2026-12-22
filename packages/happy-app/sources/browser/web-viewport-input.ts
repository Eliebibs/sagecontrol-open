import type { BrowserInputEvent, BrowserPasteContent } from '@slopus/happy-wire';
import { readPasteEvent } from './clipboard-content';
import { pagePoint, pageScale, TouchIntent, wheelPixels, type ViewportSize } from './viewport-input';

const MOUSE_BUTTONS = ['left', 'middle', 'right'] as const;
function modifiers(event: MouseEvent | KeyboardEvent): number {
    return (event.altKey ? 1 : 0) | (event.ctrlKey ? 2 : 0) | (event.metaKey ? 4 : 0) | (event.shiftKey ? 8 : 0);
}

export interface WebInputOptions {
    frameSize: () => ViewportSize;
    send: (event: BrowserInputEvent) => void;
    copy: () => void;
    keyboardTarget?: HTMLTextAreaElement;
    paste: (content: Promise<BrowserPasteContent>) => void;
    error: (message: string) => void;
}

export function bindWebViewportInput(canvas: HTMLCanvasElement, options: WebInputOptions): () => void {
    const { send } = options;
    const keyboardTarget: HTMLElement = options.keyboardTarget ?? canvas;
    const clearBridge = () => { if (options.keyboardTarget) options.keyboardTarget.value = ''; };
    const touch = new TouchIntent();
    const abort = new AbortController();
    const signal = abort.signal;
    let pointer: number | null = null;
    let moveFrame = 0;
    let move: Extract<BrowserInputEvent, { kind: 'mouse' }> | null = null;
    let wheelFrame = 0;
    let wheel: Extract<BrowserInputEvent, { kind: 'mouse' }> | null = null;
    const localPoint = (event: PointerEvent) => {
        const rect = canvas.getBoundingClientRect();
        return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    const point = (event: MouseEvent, captured = false) => {
        const rect = canvas.getBoundingClientRect();
        return pagePoint({ x: event.clientX - rect.left, y: event.clientY - rect.top }, rect, options.frameSize(), captured);
    };
    const flushMove = () => {
        if (moveFrame) cancelAnimationFrame(moveFrame);
        moveFrame = 0;
        if (move) send(move);
        move = null;
    };
    const queueMove = (event: Extract<BrowserInputEvent, { kind: 'mouse' }>) => {
        move = event;
        if (!moveFrame) moveFrame = requestAnimationFrame(flushMove);
    };
    const queueWheel = (event: Extract<BrowserInputEvent, { kind: 'mouse' }>) => {
        wheel = { ...event, deltaX: (wheel?.deltaX ?? 0) + (event.deltaX ?? 0), deltaY: (wheel?.deltaY ?? 0) + (event.deltaY ?? 0) };
        if (wheelFrame) return;
        wheelFrame = requestAnimationFrame(() => {
            wheelFrame = 0;
            if (wheel) send(wheel);
            wheel = null;
        });
    };
    const reset = () => {
        touch.cancel();
        pointer = null;
        if (moveFrame) cancelAnimationFrame(moveFrame);
        moveFrame = 0;
        move = null;
        if (wheelFrame) cancelAnimationFrame(wheelFrame);
        wheelFrame = 0;
        wheel = null;
        send({ kind: 'reset' });
    };

    canvas.addEventListener('pointerdown', (event) => {
        if (!event.isPrimary) { reset(); return; }
        const target = point(event);
        if (!target) return;
        flushMove();
        keyboardTarget.focus({ preventScroll: true });
        pointer = event.pointerId;
        canvas.setPointerCapture(event.pointerId);
        if (event.pointerType === 'touch') touch.begin(localPoint(event));
        else send({ kind: 'mouse', type: 'mousePressed', ...target, button: MOUSE_BUTTONS[event.button] ?? 'left', clickCount: event.detail || 1, modifiers: modifiers(event) });
        event.preventDefault();
        event.stopPropagation();
    }, { signal });
    canvas.addEventListener('pointermove', (event) => {
        const target = point(event, pointer === event.pointerId);
        if (!target) return;
        if (event.pointerType === 'touch') {
            if (pointer !== event.pointerId) return;
            const delta = touch.move(localPoint(event));
            if (delta) {
                const scale = pageScale(canvas.getBoundingClientRect(), options.frameSize());
                queueWheel({ kind: 'mouse', type: 'mouseWheel', ...target, deltaX: delta.x / scale, deltaY: delta.y / scale });
            }
        } else {
            queueMove({ kind: 'mouse', type: 'mouseMoved', ...target, modifiers: modifiers(event) });
        }
    }, { signal });
    canvas.addEventListener('pointerup', (event) => {
        if (pointer !== event.pointerId) return;
        if (event.pointerType === 'touch') {
            const tap = touch.end();
            const target = tap && pagePoint(tap, canvas.getBoundingClientRect(), options.frameSize());
            if (target) {
                send({ kind: 'mouse', type: 'mousePressed', ...target, button: 'left', clickCount: 1 });
                send({ kind: 'mouse', type: 'mouseReleased', ...target, button: 'left', clickCount: 1 });
            }
        } else {
            flushMove();
            const target = point(event, true);
            if (target) send({ kind: 'mouse', type: 'mouseReleased', ...target, button: MOUSE_BUTTONS[event.button] ?? 'left', clickCount: event.detail || 1, modifiers: modifiers(event) });
            else send({ kind: 'reset' });
        }
        pointer = null;
        canvas.releasePointerCapture(event.pointerId);
        event.preventDefault();
    }, { signal });
    canvas.addEventListener('pointercancel', reset, { signal });
    canvas.addEventListener('lostpointercapture', () => { if (pointer !== null) reset(); }, { signal });
    canvas.addEventListener('wheel', (event) => {
        const target = point(event);
        if (!target) return;
        const rect = canvas.getBoundingClientRect();
        const scale = pageScale(rect, options.frameSize());
        queueWheel({ kind: 'mouse', type: 'mouseWheel', ...target,
            deltaX: wheelPixels(event.deltaX, event.deltaMode, rect.height) / scale,
            deltaY: wheelPixels(event.deltaY, event.deltaMode, rect.height) / scale, modifiers: modifiers(event) });
        event.preventDefault();
        event.stopPropagation();
    }, { passive: false, signal });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
    canvas.addEventListener('focus', () => keyboardTarget.focus({ preventScroll: true }), { signal });
    keyboardTarget.addEventListener('keydown', (event) => {
        if (event.isComposing || event.key === 'Process' || event.key === 'Dead') return;
        const command = event.metaKey || event.ctrlKey;
        if (command && ['l', 't', 'w', 'r', 'n', ','].includes(event.key.toLowerCase())) return;
        if (command && event.key.toLowerCase() === 'v') { event.stopPropagation(); return; }
        if (command && event.key.toLowerCase() === 'c') {
            options.copy(); event.preventDefault(); event.stopPropagation(); return;
        }
        send({ kind: 'key', type: 'keyDown', key: event.key, code: event.code, modifiers: modifiers(event) });
        event.preventDefault();
        event.stopPropagation();
    }, { signal });
    keyboardTarget.addEventListener('keyup', (event) => {
        if (!event.isComposing) send({ kind: 'key', type: 'keyUp', key: event.key, code: event.code, modifiers: modifiers(event) });
        if (!['Meta', 'Control', 'Alt', 'Shift'].includes(event.key)) event.stopPropagation();
    }, { signal });
    keyboardTarget.addEventListener('paste', (event) => {
        event.preventDefault(); event.stopPropagation();
        try {
            options.paste(readPasteEvent(event.clipboardData));
        } catch (error) { options.error(error instanceof Error ? error.message : 'Could not paste.'); }
        clearBridge();
    }, { signal });
    keyboardTarget.addEventListener('compositionend', (event) => {
        if (event.data) send({ kind: 'key', type: 'char', text: event.data });
        clearBridge();
    }, { signal });
    keyboardTarget.addEventListener('input', (event) => {
        const input = event as InputEvent;
        if (input.isComposing) return;
        if (input.inputType === 'insertText' && input.data) send({ kind: 'key', type: 'char', text: input.data });
        clearBridge();
    }, { signal });
    keyboardTarget.addEventListener('blur', () => { clearBridge(); reset(); }, { signal });
    window.addEventListener('blur', reset, { signal });
    return () => { reset(); abort.abort(); };
}
