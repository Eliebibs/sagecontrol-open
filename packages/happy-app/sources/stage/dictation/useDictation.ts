import * as React from 'react';

import type { MultiTextInputHandle } from '@/components/MultiTextInput';
import { haptic } from '@/orbit';
import { storage } from '@/sync/storage';
import { t } from '@/text';
import { resetVoiceLevels, setVoiceLevels } from '@/realtime/voiceAudioLevels';
import { requestMicrophonePermission } from '@/utils/microphonePermissions';

import {
    applyCompleted, createDictationBuffer, markWritten, rebase, renderDictation,
    type DictationBuffer,
} from './dictationBuffer';
import { resolveDictationMachine, startLocalDictation } from './localDictation';
import { TranscriptionError, describeStartFailure, failureLine, type TranscriptionFailure, type TranscriptionSession } from './transcriptionTypes';
import type { DictationDebugKind } from './panelState';

export const DICTATION_SILENCE_MS = 60_000;

export type DictationState = 'idle' | 'connecting' | 'listening';

export interface Dictation {
    state: DictationState;
    error: string | null;
    failure: string | null;
    dismissFailure: () => void;
    active: boolean;
    toggle: () => void;
    stop: (opts?: { flush?: boolean }) => void;
}

export function useDictation(inputRef: React.RefObject<MultiTextInputHandle | null>): Dictation {
    const [state, setState] = React.useState<DictationState>('idle');
    const [error, setError] = React.useState<string | null>(null);
    const [failure, setFailure] = React.useState<string | null>(null);
    const stateRef = React.useRef<DictationState>('idle');
    const sessionRef = React.useRef<TranscriptionSession | null>(null);
    const bufferRef = React.useRef<DictationBuffer | null>(null);
    const silenceTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    const generation = React.useRef(0);
    const tokenRef = React.useRef<{ open: boolean } | null>(null);
    const finishing = React.useRef(false);

    const setBoth = React.useCallback((next: DictationState) => {
        stateRef.current = next;
        setState(next);
    }, []);

    const clearSilence = () => {
        if (silenceTimer.current) { clearTimeout(silenceTimer.current); silenceTimer.current = null; }
    };

    const stop = React.useCallback((opts?: { flush?: boolean; reason?: string; failed?: boolean }) => {
        if (stateRef.current === 'idle') return;
        generation.current += 1;
        clearSilence();
        const session = sessionRef.current;
        sessionRef.current = null;
        const wasListening = stateRef.current === 'listening';
        setBoth('idle');
        if (wasListening) haptic('confirm');
        if (opts?.reason) (opts.failed ? setFailure : setError)(opts.reason);
        resetVoiceLevels();
        const token = tokenRef.current;
        if (session) {
            finishing.current = true;
            void session.stop({ flush: opts?.flush }).finally(() => {
                if (token) token.open = false;
                if (tokenRef.current === token) { tokenRef.current = null; bufferRef.current = null; }
                finishing.current = false;
            });
        } else {
            if (token) token.open = false;
            bufferRef.current = null;
        }
    }, [setBoth]);

    const armSilence = React.useCallback(() => {
        clearSilence();
        silenceTimer.current = setTimeout(() => stop({ reason: t('stage.composer.dictationSilence') }), DICTATION_SILENCE_MS);
    }, [stop]);

    const write = React.useCallback((edit: (b: DictationBuffer) => DictationBuffer) => {
        const input = inputRef.current;
        if (!input || !bufferRef.current) return;
        let buf = rebase(bufferRef.current, input.getText());
        buf = edit(buf);
        const text = renderDictation(buf);
        bufferRef.current = markWritten(buf, text);
        if (text !== input.getText()) input.setTextAndSelection(text, { start: text.length, end: text.length });
    }, [inputRef]);

    const onText = React.useCallback((text: string) => {
        armSilence();
        write((b) => applyCompleted(b, 'take', text));
    }, [armSilence, write]);

    const failureCopy = (kind: TranscriptionFailure, detail: string): string =>
        kind === 'permission' ? t('stage.composer.dictationMicDenied')
            : kind === 'no-device' ? t('stage.composer.dictationNoMic')
                : kind === 'offline' ? t('stage.composer.dictationOffline')
                    : kind === 'unavailable' ? t('stage.composer.dictationUnavailable')
                        : failureLine(t('stage.composer.dictationFailed'), detail);

    const start = React.useCallback(async () => {
        if (stateRef.current !== 'idle' || finishing.current) return;
        setError(null);
        setFailure(null);
        const realtime = storage.getState().realtimeStatus;
        if (realtime === 'connected' || realtime === 'connecting') {
            setError(t('stage.composer.dictationVoiceLive'));
            return;
        }
        haptic('menu');
        const gen = ++generation.current;
        setBoth('connecting');
        try {
            const perm = await requestMicrophonePermission();
            if (gen !== generation.current) return;
            if (!perm.granted) {
                throw new TranscriptionError(perm.failure === 'no-device' ? 'no-device' : 'permission');
            }
            const machineId = resolveDictationMachine();
            bufferRef.current = createDictationBuffer(inputRef.current?.getText() ?? '');
            const token = { open: true };
            tokenRef.current = token;
            const session = await startLocalDictation(machineId, {
                onText: (text) => { if (token.open) onText(text); },
                onLevel: (level) => { if (token.open) setVoiceLevels({ user: level }); },
                onFailed: (kind, detail) => {
                    if (gen !== generation.current) return;
                    sessionRef.current = null;
                    stop({ flush: false, failed: true, reason: failureCopy(kind, detail) });
                },
            });
            if (gen !== generation.current) { token.open = false; void session.stop({ flush: false }); return; }
            sessionRef.current = session;
            setBoth('listening');
            armSilence();
        } catch (e) {
            if (gen !== generation.current) return;
            const { failure: kind, detail } = describeStartFailure(e);
            if (kind === 'network') console.warn('[dictation] start failed:', e);
            sessionRef.current = null;
            bufferRef.current = null;
            if (tokenRef.current) tokenRef.current.open = false;
            generation.current += 1;
            clearSilence();
            setBoth('idle');
            haptic('refuse');
            setFailure(failureCopy(kind, detail));
        }
    }, [armSilence, inputRef, onText, setBoth, stop]);

    const dismissFailure = React.useCallback(() => setFailure(null), []);

    React.useEffect(() => {
        if (!__DEV__) return;
        let fake: ReturnType<typeof setInterval> | null = null;
        const endFake = () => { if (fake) { clearInterval(fake); fake = null; } resetVoiceLevels(); };
        (globalThis as any).__sageDictationDebug = {
            fail: (kind: DictationDebugKind = 'offline') => {
                endFake();
                setFailure(kind === 'offline' ? t('stage.composer.dictationOffline')
                    : kind === 'unavailable' ? t('stage.composer.dictationUnavailable')
                        : failureLine(t('stage.composer.dictationFailed'), 'rpc: unexpected'));
            },
            listen: () => {
                setFailure(null);
                setBoth('listening');
                endFake();
                const t0 = Date.now();
                fake = setInterval(() => setVoiceLevels({ user: 0.15 + 0.4 * Math.abs(Math.sin((Date.now() - t0) / 260)) }), 66);
            },
            reset: () => { endFake(); setFailure(null); setBoth('idle'); },
        };
        return () => { endFake(); delete (globalThis as any).__sageDictationDebug; };
    }, [setBoth]);

    const toggle = React.useCallback(() => {
        if (stateRef.current === 'idle') void start();
        else stop();
    }, [start, stop]);

    React.useEffect(() => () => {
        generation.current += 1;
        clearSilence();
        const session = sessionRef.current;
        sessionRef.current = null;
        if (tokenRef.current) tokenRef.current.open = false;
        if (session) void session.stop({ flush: false });
        resetVoiceLevels();
    }, []);

    return { state, error, failure, dismissFailure, active: state !== 'idle', toggle, stop };
}
