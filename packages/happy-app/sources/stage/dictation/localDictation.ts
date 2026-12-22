import { apiSocket } from '@/sync/apiSocket';
import { storage } from '@/sync/storage';
import { isMachineOnline } from '@/utils/machineUtils';
import { resolveBrowserPaneTarget } from '@/browser/openBrowserPane';

import { startMicCapture } from './micCapture';
import { concatPcm, pcmToBase64 } from './pcm';
import { TranscriptionError, type TranscriptionHandlers, type TranscriptionSession } from './transcriptionTypes';

const PUMP_MS = 300;
const MIN_CHUNK_SAMPLES = 9_600;
const MAX_CHUNK_SAMPLES = 200_000;
const MAX_CONSECUTIVE_FAILURES = 3;

type DictationReply =
    | { ok: true; text: string; final: boolean }
    | { ok: false; code: string; error: string };

export function resolveDictationMachine(): string {
    const target = resolveBrowserPaneTarget();
    if (!target.ok) throw new TranscriptionError('offline', target.error);
    const machine = storage.getState().machines[target.machineId];
    if (!machine || !isMachineOnline(machine)) throw new TranscriptionError('offline', 'machine offline');
    return target.machineId;
}

function rpc(machineId: string, params: Record<string, unknown>): Promise<DictationReply> {
    return apiSocket.machineRPC<DictationReply, Record<string, unknown>>(machineId, 'dictation', params);
}

function failureOf(reply: { code: string; error: string }): TranscriptionError {
    if (reply.code === 'whisper-missing' || reply.code === 'ffmpeg-missing') return new TranscriptionError('unavailable', reply.error);
    return new TranscriptionError('network', `${reply.code}: ${reply.error}`);
}

function newId(): string {
    return `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export async function startLocalDictation(machineId: string, handlers: TranscriptionHandlers): Promise<TranscriptionSession> {
    const id = newId();
    let started: DictationReply;
    try {
        started = await rpc(machineId, { op: 'start', id });
    } catch (e) {
        throw new TranscriptionError('offline', e instanceof Error ? e.message : String(e));
    }
    if (!started.ok) throw failureOf(started);

    let pending: Int16Array[] = [];
    let pendingSamples = 0;
    let seq = 0;
    let inFlight: Promise<void> | null = null;
    let stopped = false;
    let failures = 0;
    let lastText = '';

    const fail = (e: TranscriptionError) => {
        if (stopped) return;
        stopped = true;
        mic?.stop();
        clearInterval(timer);
        handlers.onFailed(e.failure, e.message);
        void rpc(machineId, { op: 'stop', id }).catch(() => {});
    };

    const emit = (text: string, final: boolean) => {
        if (text !== lastText || final) { lastText = text; handlers.onText(text, final); }
    };

    const sendPending = (): Promise<void> => {
        const take: Int16Array[] = [];
        let n = 0;
        while (pending.length && n < MAX_CHUNK_SAMPLES) {
            const next = pending[0]!;
            if (n + next.length > MAX_CHUNK_SAMPLES && n > 0) break;
            take.push(pending.shift()!);
            n += next.length;
        }
        pendingSamples -= n;
        const audio = pcmToBase64(concatPcm(take));
        const mySeq = seq++;
        return rpc(machineId, { op: 'chunk', id, seq: mySeq, format: 'pcm16', audio }).then((reply) => {
            if (!reply.ok) { fail(failureOf(reply)); return; }
            failures = 0;
            if (!stopped) emit(reply.text, false);
        }, (e) => {
            if (++failures >= MAX_CONSECUTIVE_FAILURES) fail(new TranscriptionError('offline', e instanceof Error ? e.message : String(e)));
        });
    };

    const pump = () => {
        if (stopped || inFlight || pendingSamples < MIN_CHUNK_SAMPLES) return;
        inFlight = sendPending().finally(() => { inFlight = null; });
    };
    const timer = setInterval(pump, PUMP_MS);

    let mic: Awaited<ReturnType<typeof startMicCapture>> | null = null;
    try {
        mic = await startMicCapture({
            onPcm: (pcm) => { if (!stopped) { pending.push(pcm); pendingSamples += pcm.length; } },
            onLevel: (level) => handlers.onLevel?.(level),
        });
    } catch (e) {
        clearInterval(timer);
        void rpc(machineId, { op: 'stop', id }).catch(() => {});
        throw e;
    }

    return {
        async stop(opts) {
            if (stopped) return;
            stopped = true;
            mic?.stop();
            clearInterval(timer);
            const flush = opts?.flush !== false;
            try {
                await inFlight;
                if (flush) {
                    while (pendingSamples > 0) await sendPending();
                    const done = await rpc(machineId, { op: 'stop', id });
                    if (done.ok) emit(done.text, true);
                } else {
                    void rpc(machineId, { op: 'stop', id }).catch(() => {});
                }
            } catch {
                void rpc(machineId, { op: 'stop', id }).catch(() => {});
            }
        },
    };
}
