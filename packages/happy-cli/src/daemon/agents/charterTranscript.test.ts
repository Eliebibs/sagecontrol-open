import { describe, expect, it } from 'vitest';
import { extractCharterInput, seedCharterFrom } from './charterTranscript';

const line = (obj: unknown) => JSON.stringify(obj);
const user = (text: string, extra: Record<string, unknown> = {}) =>
  line({ type: 'user', sessionId: 's', uuid: 'u', message: { role: 'user', content: text }, ...extra });
const assistant = (text: string) =>
  line({ type: 'assistant', sessionId: 's', uuid: 'a', message: { role: 'assistant', content: [{ type: 'text', text }] } });

describe('extractCharterInput', () => {
  it('returns null for empty/garbage transcripts', () => {
    expect(extractCharterInput('')).toBeNull();
    expect(extractCharterInput('not json\n{"type":"summary"}')).toBeNull();
  });

  it('finds the first real user prompt, skipping meta and system-reminder noise', () => {
    const jsonl = [
      line({ type: 'summary', summary: 'x', leafUuid: 'l' }),
      user('<system-reminder>ignore me</system-reminder>', { isMeta: true }),
      user('sr wrapper <system-reminder>noise</system-reminder> fix the roster search'),
      assistant('on it'),
    ].join('\n');
    const out = extractCharterInput(jsonl)!;
    expect(out.firstUserPrompt).toBe('sr wrapper fix the roster search');
    expect(out.messageCount).toBe(2);
  });

  it('handles array-form user content and skips tool_result-only messages', () => {
    const jsonl = [
      user('build the thing'),
      line({ type: 'user', uuid: 'u2', message: { role: 'user', content: [{ type: 'tool_result', content: 'out' }] } }),
      line({ type: 'user', uuid: 'u3', message: { role: 'user', content: [{ type: 'text', text: 'also test it' }] } }),
    ].join('\n');
    const out = extractCharterInput(jsonl)!;
    expect(out.firstUserPrompt).toBe('build the thing');
    expect(out.messageCount).toBe(2);
    expect(out.tail).toContain('also test it');
  });

  it('strips the injected date/time stamp', () => {
    const jsonl = user('fix the header [Current date/time: Wed, Sep 2, 2026, 10:04 AM EDT · 14:04 UTC]');
    expect(extractCharterInput(jsonl)!.firstUserPrompt).toBe('fix the header');
  });

  it('skips slash-command wrapper messages when finding the first prompt', () => {
    const jsonl = [
      user('<command-name>/clear</command-name>'),
      user('real mission statement'),
    ].join('\n');
    expect(extractCharterInput(jsonl)!.firstUserPrompt).toBe('real mission statement');
  });

  it('caps the tail from the END', () => {
    const jsonl = [user('first'), assistant('A'.repeat(50_000)), user('last words')].join('\n');
    const out = extractCharterInput(jsonl, { tailBytes: 1000 })!;
    expect(out.tail.length).toBeLessThanOrEqual(1000);
    expect(out.tail).toContain('last words');
    expect(out.firstUserPrompt).toBe('first');
  });
});

describe('seedCharterFrom', () => {
  it('passes short prompts through and truncates long ones at 200 chars with an ellipsis', () => {
    expect(seedCharterFrom('short mission')).toBe('short mission');
    const seeded = seedCharterFrom('y'.repeat(500));
    expect(seeded.length).toBe(200);
    expect(seeded.endsWith('…')).toBe(true);
  });
});
