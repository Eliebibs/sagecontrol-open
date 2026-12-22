import { describe, expect, it } from 'vitest';
import { createReducer, reducer } from './reducer/reducer';
import { normalizeRawMessage, type RawRecord } from './typesRaw';

function envelope(id: string, time: number, ev: Record<string, unknown>, turn?: string): RawRecord {
    return { role: 'session', content: { type: 'session', data: {
        id, time, role: 'agent', ...(turn ? { turn } : {}), ev,
    } } } as RawRecord;
}

describe('persisted transcript with optional turn correlation', () => {
    it.each([undefined, 'parent-turn'])('renders the same text and tools with turn=%s', (turn) => {
        const rows = [
            envelope('text', 1, { t: 'text', text: 'Checking the Android build' }, turn),
            envelope('tool', 2, { t: 'tool-call-start', call: 'build', name: 'Bash',
                title: 'Build Android', description: 'Check output', args: { command: 'build' } }, turn),
            envelope('end', 3, { t: 'tool-call-end', call: 'build' }, turn),
            envelope('service', 4, { t: 'service', text: 'Build complete' }, turn),
        ];
        const normalized = rows.map((row, index) => normalizeRawMessage(`server-${index}`, null, index, row));
        expect(normalized.every(Boolean)).toBe(true);
        const state = createReducer();
        const result = reducer(state, normalized.filter(row => row !== null));
        expect(result.messages).toEqual(expect.arrayContaining([
            expect.objectContaining({ kind: 'agent-text', text: 'Checking the Android build' }),
            expect.objectContaining({ kind: 'tool-call', tool: expect.objectContaining({ name: 'Bash', state: 'completed' }) }),
            expect.objectContaining({ kind: 'agent-text', text: 'Build complete' }),
        ]));
        expect(reducer(state, normalized.filter(row => row !== null)).messages).toHaveLength(0);
    });

    it('keeps lifecycle-only records invisible while preserving subsequent content', () => {
        expect(normalizeRawMessage('start', null, 1, envelope('start', 1, { t: 'turn-start' }))).toBeNull();
        const ready = normalizeRawMessage('ready', null, 2, envelope('ready', 2, { t: 'turn-end', status: 'completed' }));
        const text = normalizeRawMessage('text', null, 3, envelope('text', 3, { t: 'text', text: 'Still visible' }));
        const result = reducer(createReducer(), [ready!, text!]);
        expect(result.hasReadyEvent).toBe(true);
        expect(result.messages).toHaveLength(1);
        expect(result.messages[0]).toMatchObject({ kind: 'agent-text', text: 'Still visible' });
    });
});
