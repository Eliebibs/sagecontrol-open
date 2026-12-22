import { describe, expect, it } from 'vitest';
import { TranscriptionError, describeStartFailure, failureLine } from './transcriptionTypes';

describe('start failure reporting', () => {
    it('keeps the kind of a tagged error and the detail of any other', () => {
        expect(describeStartFailure(new TranscriptionError('permission', 'denied'))).toEqual({ failure: 'permission', detail: 'denied' });
        expect(describeStartFailure({ isTranscriptionError: true, failure: 'no-device', message: 'x' }).failure).toBe('no-device');
        expect(describeStartFailure(new TypeError('undefined is not a function'))).toEqual({ failure: 'network', detail: 'undefined is not a function' });
    });
    it('truncates the underlying text to 80 chars', () => {
        const line = failureLine('Dictation failed', 'x'.repeat(200));
        expect(line.startsWith('Dictation failed: ')).toBe(true);
        expect(line.length).toBe('Dictation failed: '.length + 80);
        expect(failureLine('Dictation failed', '')).toBe('Dictation failed');
    });
});
