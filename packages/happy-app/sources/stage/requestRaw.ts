import { stringifyToolCommand } from '@/utils/toolCommand';

export const RAW_CAP_CHARS = 8000;

export interface RawRequest {
    raw: string;
    description: string;
    truncated: boolean;
}

function str(v: unknown): string {
    return typeof v === 'string' ? v : '';
}

function block(prefix: '-' | '+', text: string): string {
    return text.split('\n').map((l) => `${prefix} ${l}`).join('\n');
}

function editBody(input: Record<string, unknown>): string {
    const path = str(input.file_path) || str(input.path);
    const oldS = str(input.old_string);
    const newS = str(input.new_string);
    const parts: string[] = [];
    if (path) parts.push(path);
    if (oldS || newS) parts.push([oldS ? block('-', oldS) : '', newS ? block('+', newS) : ''].filter(Boolean).join('\n'));
    const edits = input.edits;
    if (Array.isArray(edits)) {
        for (const e of edits) {
            if (e && typeof e === 'object') {
                const rec = e as Record<string, unknown>;
                parts.push([str(rec.old_string) ? block('-', str(rec.old_string)) : '', str(rec.new_string) ? block('+', str(rec.new_string)) : ''].filter(Boolean).join('\n'));
            }
        }
    }
    const content = str(input.content);
    if (content) parts.push(content);
    return parts.join('\n\n');
}

const EDIT_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
const EDIT_KEYS = ['file_path', 'path', 'old_string', 'new_string', 'edits', 'content'];

function withRest(primary: string, o: Record<string, unknown>, shown: string[]): string {
    const rest: Record<string, unknown> = { ...o };
    delete rest.description;
    for (const k of shown) delete rest[k];
    return Object.keys(rest).length ? `${primary}\n${safeJson(rest)}` : primary;
}

export function requestRaw(tool: string, input: unknown): RawRequest {
    if (input === null || input === undefined) return { raw: '', description: '', truncated: false };
    if (typeof input === 'string') return cap({ raw: input.trim(), description: '' });
    if (typeof input !== 'object') return cap({ raw: String(input), description: '' });

    const o = input as Record<string, unknown>;
    const description = str(o.description).trim();

    const parsed = Array.isArray(o.parsed_cmd) ? (o.parsed_cmd as Array<{ cmd?: unknown }>) : null;
    const command = stringifyToolCommand(o.command) ?? (parsed && parsed.length === 1 ? stringifyToolCommand(parsed[0]?.cmd) : undefined);
    if (command) return cap({ raw: withRest(command, o, ['command', 'parsed_cmd']), description });

    if (EDIT_TOOLS.has(tool)) {
        const body = editBody(o);
        if (body.trim()) return cap({ raw: withRest(body, o, EDIT_KEYS), description });
    }

    for (const key of ['file_path', 'path', 'url', 'pattern', 'query']) {
        const v = o[key];
        if (typeof v === 'string' && v.trim()) return cap({ raw: withRest(v.trim(), o, [key]), description });
    }

    const rest: Record<string, unknown> = { ...o };
    delete rest.description;
    return cap({ raw: Object.keys(rest).length ? safeJson(rest) : (tool || ''), description });
}

function safeJson(v: unknown): string {
    try { return JSON.stringify(v, null, 2); } catch { return String(v); }
}

function cap(r: { raw: string; description: string }): RawRequest {
    if (r.raw.length <= RAW_CAP_CHARS) return { ...r, truncated: false };
    return { raw: r.raw.slice(0, RAW_CAP_CHARS), description: r.description, truncated: true };
}
