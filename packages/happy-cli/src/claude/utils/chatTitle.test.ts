import { describe, expect, it } from 'vitest';
import { normalizeChatTitle } from './chatTitle';

describe('normalizeChatTitle', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeChatTitle('  Fix   Login \n Redirect ')).toBe('Fix Login Redirect');
  });
  it('strips surrounding quotes', () => {
    expect(normalizeChatTitle('"Fix Login"')).toBe('Fix Login');
    expect(normalizeChatTitle('“Pane Leak”')).toBe('Pane Leak');
  });
  it('reduces paths to the last segment', () => {
    expect(normalizeChatTitle('packages/happy-app/sync.ts')).toBe('sync.ts');
  });
  it('caps at 32 chars on a word boundary', () => {
    const out = normalizeChatTitle('Investigate the flaky websocket reconnect backoff behaviour');
    expect(out.length).toBeLessThanOrEqual(32);
    expect(out).toBe('Investigate the flaky websocket');
  });
  it('hard-cuts a single long word', () => {
    expect(normalizeChatTitle('x'.repeat(50))).toHaveLength(32);
  });
  it('keeps short titles untouched and never throws on empty', () => {
    expect(normalizeChatTitle('Dark Mode Toggle')).toBe('Dark Mode Toggle');
    expect(normalizeChatTitle('')).toBe('');
  });
});
