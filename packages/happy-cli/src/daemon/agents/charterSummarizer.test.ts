import { describe, expect, it } from 'vitest';
import { buildSummarizePrompt, parseSummaryResponse } from './charterSummarizer';

describe('buildSummarizePrompt', () => {
  it('includes the mission, tail and existing digest', () => {
    const p = buildSummarizePrompt({
      name: 'roster-agent', projectPath: '/repo', firstUserPrompt: 'fix roster search',
      tail: 'USER: fix roster search', existingCharter: '', existingDigest: 'old digest',
    });
    expect(p).toContain('fix roster search');
    expect(p).toContain('old digest');
    expect(p).toContain('JSON');
  });
});

describe('parseSummaryResponse', () => {
  it('parses a plain JSON object', () => {
    expect(parseSummaryResponse('{"charter":"owns X","digest":"did Y"}')).toEqual({ charter: 'owns X', digest: 'did Y' });
  });
  it('parses JSON wrapped in a code fence or prose', () => {
    const out = parseSummaryResponse('Sure:\n```json\n{"charter":"owns X","digest":"line1\\nline2"}\n```');
    expect(out?.charter).toBe('owns X');
    expect(out?.digest).toContain('line2');
  });
  it('accepts an array-of-lines digest', () => {
    const out = parseSummaryResponse('{"charter":"owns X","digest":["line1","line2"]}');
    expect(out).toEqual({ charter: 'owns X', digest: 'line1\nline2' });
  });
  it('rejects garbage and empty fields', () => {
    expect(parseSummaryResponse('no json here')).toBeNull();
    expect(parseSummaryResponse('{"charter":"","digest":""}')).toBeNull();
    expect(parseSummaryResponse('{"charter":42}')).toBeNull();
  });
});

describe('name + tags (the Guild search fields)', () => {
  it('parses an optional name and normalised tags', () => {
    const out = parseSummaryResponse(JSON.stringify({
      charter: 'owns email', digest: 'd',
      name: '  Email deliverability &   sender reputation ',
      tags: ['Email', 'deliverability', 'email', ' inbox placement ', 42, ''],
    }))!;
    expect(out.name).toBe('Email deliverability & sender reputation');
    expect(out.tags).toEqual(['email', 'deliverability', 'inbox placement']);
  });

  it('omits name/tags when absent or unusable, without failing the summary', () => {
    const out = parseSummaryResponse('{"charter":"c","digest":"d","tags":"not-a-list","name":""}')!;
    expect(out.charter).toBe('c');
    expect(out.name).toBeUndefined();
    expect(out.tags).toBeUndefined();
  });

  it('asks for a name only when the engine may write one', () => {
    const base = { name: 'acme', projectPath: '/r/acme', firstUserPrompt: 'fix', tail: 't', existingCharter: '', existingDigest: '' };
    expect(buildSummarizePrompt({ ...base, nameIsAuto: true })).toContain('"name"');
    expect(buildSummarizePrompt({ ...base, nameIsAuto: false })).not.toContain('"name"');
    expect(buildSummarizePrompt({ ...base, existingTags: ['search', 'ranking'] })).toContain('Current tags: search, ranking');
  });
});
