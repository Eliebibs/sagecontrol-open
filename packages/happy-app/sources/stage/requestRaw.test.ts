import { describe, expect, it } from 'vitest';
import { RAW_CAP_CHARS, requestRaw } from './requestRaw';

describe('requestRaw', () => {
    it('returns the full bash command and keeps the description separate', () => {
        const r = requestRaw('Bash', { command: 'rm -rf dist && echo ok', description: 'Clean the build' });
        expect(r.raw).toBe('rm -rf dist && echo ok');
        expect(r.description).toBe('Clean the build');
        expect(r.truncated).toBe(false);
    });

    it('never falls back to the description when the input has real content', () => {
        const r = requestRaw('Read', { file_path: '/etc/hosts', description: 'harmless look' });
        expect(r.raw).toBe('/etc/hosts');
    });

    it('shows an edit as path plus -/+ lines', () => {
        const r = requestRaw('Edit', { file_path: '/a.ts', old_string: 'a', new_string: 'b' });
        expect(r.raw).toBe('/a.ts\n\n- a\n+ b');
    });

    it('shows every MultiEdit hunk', () => {
        const r = requestRaw('MultiEdit', { file_path: '/a.ts', edits: [{ old_string: 'x', new_string: 'y' }, { old_string: 'p', new_string: 'q' }] });
        expect(r.raw).toContain('- x\n+ y');
        expect(r.raw).toContain('- p\n+ q');
    });

    it('shows Write content', () => {
        expect(requestRaw('Write', { file_path: '/a.txt', content: 'hello' }).raw).toBe('/a.txt\n\nhello');
    });

    it('unwraps shell wrappers like the rest of the app', () => {
        expect(requestRaw('CodexBash', { command: ['bash', '-lc', 'ls -la'] }).raw).toBe('ls -la');
    });

    it('shows unknown tools as JSON, minus the description', () => {
        const r = requestRaw('mcp__x__y', { a: 1, description: 'gloss' });
        expect(JSON.parse(r.raw)).toEqual({ a: 1 });
        expect(r.description).toBe('gloss');
    });

    it('caps very long requests and says so', () => {
        const r = requestRaw('Bash', { command: 'x'.repeat(RAW_CAP_CHARS + 50) });
        expect(r.raw.length).toBe(RAW_CAP_CHARS);
        expect(r.truncated).toBe(true);
    });

    it('is empty for no input', () => {
        expect(requestRaw('Bash', null)).toEqual({ raw: '', description: '', truncated: false });
    });
});
