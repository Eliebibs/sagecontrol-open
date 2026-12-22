import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DictationFormat } from './dictationBuffer';

const WHISPER_BIN = '/opt/homebrew/bin/whisper-cli';
const FFMPEG_BIN = '/opt/homebrew/bin/ffmpeg';
const MODELS_DIR = join(homedir(), '.sagecontrol', 'whisper-models');
const DEFAULT_MODEL = 'ggml-base.en.bin';
const VAD_MODEL = 'ggml-silero-v6.2.0.bin';
const RUN_TIMEOUT_MS = 30_000;

export type WhisperFailure = 'whisper-missing' | 'ffmpeg-missing' | 'transcribe-failed';
export type TranscribeResult = { ok: true; text: string; ms: number } | { ok: false; code: WhisperFailure; error: string };

const NON_SPEECH_ONLY = /^(?:\[(?:blank_audio|silence|noise|music|no[ _-]?speech)\]|\((?:silence|noise|music|no[ _-]?speech)\)|<\|(?:nospeech|no_speech)\|>)[\s.!?,;-]*$/i;

export function normalizeTranscript(output: string): string {
    const text = output.replace(/\s+/g, ' ').trim();
    return NON_SPEECH_ONLY.test(text) ? '' : text;
}

export function modelPath(): string {
    const override = process.env.SAGE_DICTATION_MODEL;
    if (override) return override.includes('/') ? override : join(MODELS_DIR, override);
    return join(MODELS_DIR, DEFAULT_MODEL);
}

export function whisperAvailable(): boolean {
    return existsSync(WHISPER_BIN) && existsSync(modelPath()) && existsSync(join(MODELS_DIR, VAD_MODEL));
}

export function wavHeader(dataBytes: number): Buffer {
    const h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + dataBytes, 4); h.write('WAVE', 8);
    h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
    h.writeUInt32LE(16_000, 24); h.writeUInt32LE(32_000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
    h.write('data', 36); h.writeUInt32LE(dataBytes, 40);
    return h;
}

function run(cmd: string, args: string[]): Promise<{ ok: boolean; stdout: string; stderr: string }> {
    return new Promise((resolve) => {
        const proc = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
        let stdout = ''; let stderr = ''; let settled = false;
        const done = (ok: boolean, extra = '') => {
            if (settled) return;
            settled = true; clearTimeout(timer);
            resolve({ ok, stdout, stderr: stderr + extra });
        };
        const timer = setTimeout(() => { proc.kill('SIGKILL'); done(false, '\n[timeout]'); }, RUN_TIMEOUT_MS);
        proc.stdout.on('data', (b) => { stdout += b.toString(); });
        proc.stderr.on('data', (b) => { stderr += b.toString(); });
        proc.on('error', (e) => done(false, e.message));
        proc.on('close', (code) => done(code === 0));
    });
}

export async function transcribe(audio: Buffer, format: DictationFormat): Promise<TranscribeResult> {
    if (!whisperAvailable()) return { ok: false, code: 'whisper-missing', error: 'whisper-cli or its models are not installed' };
    if (format !== 'pcm16' && !existsSync(FFMPEG_BIN)) return { ok: false, code: 'ffmpeg-missing', error: 'ffmpeg is not installed' };
    const started = Date.now();
    const dir = await mkdtemp(join(tmpdir(), 'sage-dictation-'));
    try {
        const wav = join(dir, 'audio.wav');
        if (format === 'pcm16') {
            await writeFile(wav, Buffer.concat([wavHeader(audio.length), audio]));
        } else {
            const input = join(dir, `in.${format}`);
            await writeFile(input, audio);
            const ff = await run(FFMPEG_BIN, ['-y', '-v', 'error', '-i', input, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav]);
            if (!ff.ok) return { ok: false, code: 'transcribe-failed', error: `ffmpeg: ${ff.stderr.slice(-200)}` };
        }
        const w = await run(WHISPER_BIN, [
            '-m', modelPath(), '-f', wav, '-nt', '-np', '-l', 'en', '-t', '4',
            '--vad', '-vm', join(MODELS_DIR, VAD_MODEL),
        ]);
        if (!w.ok) return { ok: false, code: 'transcribe-failed', error: `whisper: ${w.stderr.slice(-200)}` };
        return { ok: true, text: normalizeTranscript(w.stdout), ms: Date.now() - started };
    } catch (e) {
        return { ok: false, code: 'transcribe-failed', error: (e instanceof Error ? e.message : String(e)).slice(0, 200) };
    } finally {
        await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
}
