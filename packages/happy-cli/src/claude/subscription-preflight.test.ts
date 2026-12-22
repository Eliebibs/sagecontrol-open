import { describe, expect, it, vi } from 'vitest';
import { createSubscriptionPreflight } from './subscription-preflight';

const policy = { provider: 'anthropic', authentication: 'subscription-oauth', apiKeyFallback: false, extraUsage: false };

describe('subscription routing preflight', () => {
    it('caches only a verified safe policy and rechecks after thirty seconds or changing router', async () => {
        let now = 100;
        const transport = vi.fn().mockResolvedValue(policy);
        const assertRouting = createSubscriptionPreflight(transport, () => now);
        await assertRouting({});
        await assertRouting({});
        expect(transport).toHaveBeenCalledTimes(1);
        now += 30_000;
        await assertRouting({});
        expect(transport).toHaveBeenCalledTimes(2);
        await assertRouting({ SAGECONTROL_AGENT_LB_URL: 'http://127.0.0.1:3555' });
        expect(transport).toHaveBeenCalledTimes(3);
    });

    it.each([{ ...policy, apiKeyFallback: true }, { ...policy, extraUsage: true }, {}])('rejects an unsafe or old router without a credential fallback', async (response) => {
        const transport = vi.fn().mockResolvedValue(response);
        const assertRouting = createSubscriptionPreflight(transport);
        await expect(assertRouting({})).rejects.toThrow('Start or update Agent LB');
        await expect(assertRouting({})).rejects.toThrow('API billing is disabled');
        expect(transport).toHaveBeenCalledTimes(2);
    });

    it('reports unavailable routing without exposing raw transport errors', async () => {
        const assertRouting = createSubscriptionPreflight(vi.fn().mockRejectedValue(new Error('secret')));
        await expect(assertRouting({})).rejects.toThrow('run /login in Sage Control');
        await expect(assertRouting({})).rejects.not.toThrow('secret');
    });
});
