import { beforeEach, describe, expect, it, vi } from 'vitest';
const sdkQuery = vi.hoisted(() => vi.fn());
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({ query: sdkQuery }));
import { query } from './query';

describe('SDK subscription authentication', () => {
    beforeEach(() => { vi.unstubAllEnvs(); sdkQuery.mockClear(); });

    it('always forwards the prompt through subscription-only settings and environment', () => {
        vi.stubEnv('ANTHROPIC_API_KEY', 'inherited-paid-key');
        vi.stubEnv('ANTHROPIC_BASE_URL', 'https://api.anthropic.com');
        query({ prompt: 'original prompt', options: { resume: 'same-session', maxTurns: 1 } });
        expect(sdkQuery).toHaveBeenCalledOnce();
        expect(sdkQuery.mock.calls[0][0]).toMatchObject({
            prompt: 'original prompt', options: {
                resume: 'same-session', maxTurns: 1,
                env: { ANTHROPIC_API_KEY: '', ANTHROPIC_BASE_URL: 'http://127.0.0.1:2455/subscription', ANTHROPIC_AUTH_TOKEN: 'sagecontrol-subscription-only' },
                settings: { apiKeyHelper: '', env: { ANTHROPIC_API_KEY: '', ANTHROPIC_BASE_URL: 'http://127.0.0.1:2455/subscription' } },
            },
        });
        vi.unstubAllEnvs();
    });
});
