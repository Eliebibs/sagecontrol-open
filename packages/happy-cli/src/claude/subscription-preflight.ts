import { z } from 'zod';
import { resolveAgentLbUrl } from './subscription-auth';
import { subscriptionLoginRequest } from './subscription-login-transport';

const POLICY_CACHE_MS = 30_000;
const policySchema = z.object({
    provider: z.literal('anthropic'), authentication: z.literal('subscription-oauth'),
    apiKeyFallback: z.literal(false), extraUsage: z.literal(false),
});
type PolicyTransport = (path: string, body?: unknown, env?: NodeJS.ProcessEnv) => Promise<unknown>;

export function createSubscriptionPreflight(
    transport: PolicyTransport = subscriptionLoginRequest,
    now: () => number = Date.now,
): (env?: NodeJS.ProcessEnv) => Promise<void> {
    let verified: { url: string; expiresAt: number } | null = null;
    return async (env = process.env) => {
        const url = resolveAgentLbUrl(env);
        if (verified?.url === url && verified.expiresAt > now()) return;
        try {
            const result = await transport('/subscription/policy', undefined, env);
            if (!policySchema.safeParse(result).success) throw new Error('Unsupported policy');
        } catch {
            throw new Error('Claude subscription routing is unavailable. Start or update Agent LB on this host, then run /login in Sage Control if needed. API billing is disabled.');
        }
        verified = { url, expiresAt: now() + POLICY_CACHE_MS };
    };
}

export const assertSubscriptionRouting = createSubscriptionPreflight();
