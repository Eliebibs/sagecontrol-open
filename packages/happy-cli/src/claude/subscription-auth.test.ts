import { describe, expect, it } from 'vitest';
import { createSubscriptionEnvironment, resolveAgentLbUrl, SUBSCRIPTION_PROXY_TOKEN } from './subscription-auth';
import { createSubscriptionSettings, pinSubscriptionSettingsArgs } from './subscription-settings';

describe('Claude subscription transport', () => {
    it('pins inference to the strict local route after removing inherited credentials/providers/proxies', () => {
        const env = createSubscriptionEnvironment({
            ANTHROPIC_BASE_URL: 'https://api.anthropic.com',
            ANTHROPIC_API_KEY: 'paid-api-key', ANTHROPIC_AUTH_TOKEN: 'old-token',
            CLAUDE_CODE_OAUTH_TOKEN: 'expired-oauth', ANTHROPIC_CUSTOM_HEADERS: 'x-api-key: paid-key',
            CLAUDE_CODE_USE_BEDROCK: '1', CLAUDE_CODE_USE_VERTEX: '1', CLAUDE_CODE_USE_FOUNDRY: '1',
            HTTPS_PROXY: 'http://proxy.invalid', https_proxy: 'http://proxy.invalid',
            HOME: '/isolated/home', PATH: '/bin',
        });
        expect(env).toMatchObject({
            ANTHROPIC_BASE_URL: 'http://127.0.0.1:2455/subscription',
            ANTHROPIC_AUTH_TOKEN: SUBSCRIPTION_PROXY_TOKEN,
            ANTHROPIC_API_KEY: '', CLAUDE_CODE_OAUTH_TOKEN: '', ANTHROPIC_CUSTOM_HEADERS: '',
            CLAUDE_CODE_USE_BEDROCK: '0', CLAUDE_CODE_USE_VERTEX: '0', CLAUDE_CODE_USE_FOUNDRY: '0',
            HTTPS_PROXY: '', https_proxy: '', HOME: '/isolated/home', PATH: '/bin',
        });
    });

    it.each(['http://127.0.0.1:3456', 'http://localhost:3456', 'http://[::1]:3456'])('supports isolated loopback hosts: %s', (url) => {
        expect(resolveAgentLbUrl({ SAGECONTROL_AGENT_LB_URL: url })).toBe(url);
        expect(createSubscriptionEnvironment({ SAGECONTROL_AGENT_LB_URL: url }).ANTHROPIC_BASE_URL).toBe(`${url}/subscription`);
    });

    it.each([
        'https://api.anthropic.com', 'http://external.example', 'http://127.0.0.1.evil.test',
        'http://name:secret@127.0.0.1', 'http://127.0.0.1/subscription',
        'http://127.0.0.1?key=secret', 'http://127.0.0.1#fragment', 'not-a-url', '',
    ])('fails closed for an unsafe override: %s', (url) => {
        expect(() => resolveAgentLbUrl({ SAGECONTROL_AGENT_LB_URL: url })).toThrow('Agent LB must use a local HTTP URL');
    });

    it('overrides credential-bearing settings while preserving hooks and other environment', () => {
        const settings = createSubscriptionSettings({
            apiKeyHelper: 'print-paid-key',
            hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'safe-hook' }] }] },
            env: { ANTHROPIC_API_KEY: 'paid-key', ANTHROPIC_BASE_URL: 'https://api.anthropic.com', PROJECT_ENV: 'keep' },
        }, {});
        expect(settings.apiKeyHelper).toBe('');
        expect(settings.hooks?.SessionStart).toHaveLength(1);
        expect(settings.env).toMatchObject({ ANTHROPIC_API_KEY: '', ANTHROPIC_BASE_URL: 'http://127.0.0.1:2455/subscription', PROJECT_ENV: 'keep' });
    });

    it('pins the final local CLI settings without accepting earlier override flags', () => {
        const args = pinSubscriptionSettingsArgs([
            '--model', 'haiku', '--settings={"env":{"ANTHROPIC_API_KEY":"first"}}',
            '--settings', '{"env":{"ANTHROPIC_API_KEY":"second"},"model":"sonnet"}',
        ], {}, '/tmp');
        expect(args.slice(0, 3)).toEqual(['--model', 'haiku', '--settings']);
        expect(args).toHaveLength(4);
        expect(JSON.parse(args[3])).toMatchObject({ model: 'sonnet', env: { ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: SUBSCRIPTION_PROXY_TOKEN } });
    });
});
