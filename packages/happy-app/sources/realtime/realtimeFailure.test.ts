import { describe, expect, it } from 'vitest';
import { en } from '@/text/translations/en';
import {
    OPENAI_FAILURE_KEY, RealtimeHttpError, classifyOpenAIHttpFailure, openAIFailureCauseOf,
} from './realtimeFailure';

const CREDITS_BODY = '{"error":{"type":"insufficient_quota","code":"credit_balance_exhausted","message":"You have no credits remaining. Add credits to continue using the API at https://platform.openai.com/settings/organization/billing/."}}';

describe('classifyOpenAIHttpFailure', () => {
    it('reads the exact credits-exhausted 429 body as openaiCredits', () => {
        expect(classifyOpenAIHttpFailure(429, CREDITS_BODY)).toBe('openaiCredits');
    });
    it('table', () => {
        expect(classifyOpenAIHttpFailure(429, '{"error":{"type":"rate_limit_exceeded"}}')).toBe('openaiRateLimit');
        expect(classifyOpenAIHttpFailure(429, '')).toBe('openaiRateLimit');
        expect(classifyOpenAIHttpFailure(401, '{"error":{"code":"invalid_api_key"}}')).toBe('openaiAuth');
        expect(classifyOpenAIHttpFailure(403, 'nope')).toBe('openaiAuth');
        expect(classifyOpenAIHttpFailure(500, '{"error":{}}')).toBeNull();
        expect(classifyOpenAIHttpFailure(400, 'bad sdp')).toBeNull();
    });
    it('copy is the agreed sentence', () => {
        const errors = (en.errors as unknown) as Record<string, string>;
        expect(errors.openaiCredits).toBe('OpenAI credits are out. Add credits at platform.openai.com/billing.');
        expect(errors.openaiRateLimit).toBe('OpenAI is rate-limiting voice. Try again in a minute.');
        expect(errors.openaiAuth).toBe("The voice key was rejected. Check the relay's OpenAI key.");
        expect(OPENAI_FAILURE_KEY.openaiCredits).toBe('errors.openaiCredits');
    });
});

describe('openAIFailureCauseOf', () => {
    it('finds the cause on the agent-session error and through a wrapper', () => {
        const e = new RealtimeHttpError(429, CREDITS_BODY);
        expect(openAIFailureCauseOf(e)).toBe('openaiCredits');
        expect(openAIFailureCauseOf({ cause_: e })).toBe('openaiCredits');
        expect(openAIFailureCauseOf(new Error('x'))).toBeNull();
        expect(openAIFailureCauseOf(null)).toBeNull();
    });
});
