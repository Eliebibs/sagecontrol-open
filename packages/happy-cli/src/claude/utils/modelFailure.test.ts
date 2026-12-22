import { describe, expect, it } from 'vitest';

import { parseModelFailure } from './modelFailure';

describe('parseModelFailure', () => {
  it('recognizes OpenAI/agent-lb "model not supported" (live: gpt-6-asta)', () => {
    const e = new Error("The 'gpt-6-asta' model is not supported when using Codex with a ChatGPT account.");
    const res = parseModelFailure(e);
    expect(res).not.toBeNull();
    expect(res!.model).toBe('gpt-6-asta');
    expect(res!.message).toMatch(/gpt-6-asta/);
    expect(res!.message).toMatch(/model picker/i);
  });

  it('recognizes a model-not-found shape', () => {
    const e = new Error('model_not_found: The model `claude-nope-9` does not exist or you do not have access to it.');
    const res = parseModelFailure(e);
    expect(res).not.toBeNull();
    expect(res!.model).toBe('claude-nope-9');
  });

  it('recognizes an invalid-model shape without a quoted name', () => {
    const e = new Error('400 invalid_request_error: unknown model');
    const res = parseModelFailure(e);
    expect(res).not.toBeNull();
    expect(res!.model).toBeUndefined();
    expect(res!.message).toMatch(/model picker/i);
  });

  it('returns null for a quota failure (owned by parseQuotaFailure)', () => {
    expect(parseModelFailure(new Error('rate_limit_error: usage limit reached'))).toBeNull();
    expect(parseModelFailure(new Error('HTTP 429 pool exhausted'))).toBeNull();
  });

  it('returns null for an ordinary crash and non-errors', () => {
    expect(parseModelFailure(new Error('Process exited unexpectedly: ENOENT'))).toBeNull();
    expect(parseModelFailure('nope')).toBeNull();
    expect(parseModelFailure(new Error(''))).toBeNull();
  });
});
