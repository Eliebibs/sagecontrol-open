import { z } from 'zod';
import type { RpcHandlerManager } from '@/api/rpc/RpcHandlerManager';
import { subscriptionLoginRequest, SubscriptionLoginError } from './subscription-login-transport';

const FLOW_TTL_MS = 10 * 60_000;
const requestSchema = z.discriminatedUnion('action', [
    z.object({ action: z.literal('start') }),
    z.object({ action: z.literal('status'), flowId: z.string().min(1).max(256) }),
    z.object({ action: z.literal('cancel'), flowId: z.string().min(1).max(256) }),
    z.object({ action: z.literal('complete'), flowId: z.string().min(1).max(256), callback: z.string().min(1).max(4096) }),
]);
const policySchema = z.object({
    provider: z.literal('anthropic'), authentication: z.literal('subscription-oauth'),
    apiKeyFallback: z.literal(false), extraUsage: z.literal(false),
});
const startSchema = z.object({ flowId: z.string().regex(/^[A-Za-z0-9_-]+$/), authorizationUrl: z.string().url() });
const statusSchema = z.object({
    status: z.enum(['pending', 'success', 'error', 'cancelled']), accountId: z.string().nullable().optional(),
    routingStatus: z.enum(['ready', 'usage_unverified', 'extra_usage_enabled']).nullable().optional(),
});

export type SubscriptionLoginReply = {
    ok: boolean;
    flowId?: string;
    url?: string;
    status?: 'pending' | 'success' | 'error' | 'cancelled';
    error?: string;
    accountId?: string;
    routingStatus?: 'ready' | 'usage_unverified' | 'extra_usage_enabled';
};
type LoginFlow = { id: string; url: string; state: string; expiresAt: number };
type Transport = (path: string, body?: unknown) => Promise<unknown>;

function consentState(link: string): string {
    const url = new URL(link);
    const isClaudeConsent = (url.hostname === 'claude.ai' && url.pathname === '/oauth/authorize')
        || (url.hostname === 'claude.com' && url.pathname === '/cai/oauth/authorize');
    const scopes = url.searchParams.get('scope')?.split(' ') ?? [];
    const state = url.searchParams.get('state');
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !isClaudeConsent
        || url.searchParams.getAll('scope').length !== 1 || url.searchParams.getAll('state').length !== 1
        || !scopes.includes('user:inference') || scopes.some(scope => scope.startsWith('org:'))
        || !state || url.searchParams.get('code_challenge_method') !== 'S256') {
        throw new SubscriptionLoginError('Agent LB did not provide a subscription-only Claude login link. Update the host router.');
    }
    return state;
}

function normalizeCallback(value: string, expectedState: string): string {
    const trimmed = value.trim();
    let code: string | null = null;
    let state: string | null = null;
    if (/^[A-Za-z0-9_-]+#[A-Za-z0-9_-]+$/.test(trimmed)) {
        [code, state] = trimmed.split('#');
    } else {
        try {
            const url = new URL(trimmed);
            if (url.protocol !== 'https:' || url.hostname !== 'platform.claude.com'
                || url.pathname !== '/oauth/code/callback' || url.username || url.password || url.port) throw new Error();
            code = url.searchParams.get('code');
            state = url.searchParams.get('state');
        } catch {  }
    }
    if (!code || !/^[A-Za-z0-9_-]+$/.test(code) || state !== expectedState) {
        throw new SubscriptionLoginError('That code does not match this login. Use the full code from the link shown here.');
    }
    return `${code}#${state}`;
}

export function createSubscriptionLoginHandler(
    transport: Transport = subscriptionLoginRequest,
    now: () => number = Date.now,
): (params: unknown) => Promise<SubscriptionLoginReply> {
    let flow: LoginFlow | null = null;
    let chain: Promise<unknown> = Promise.resolve();
    const cancel = async () => {
        if (!flow) return;
        const id = flow.id;
        flow = null;
        await transport('/api/oauth/cancel', { flowId: id });
    };
    const status = async (): Promise<SubscriptionLoginReply> => {
        const current = flow!;
        const result = statusSchema.parse(await transport(`/api/oauth/status?flowId=${current.id}`));
        if (result.status === 'success') {
            policySchema.parse(await transport('/subscription/policy'));
            return {
                ok: true, status: 'success', flowId: current.id,
                ...(result.accountId ? { accountId: result.accountId } : {}),
                ...(result.routingStatus ? { routingStatus: result.routingStatus } : {}),
            };
        }
        return result.status === 'error'
            ? { ok: false, status: 'error', error: 'Claude could not complete login. Start again and use the new link.' }
            : { ok: true, status: result.status, flowId: current.id };
    };
    const handle = async (params: unknown): Promise<SubscriptionLoginReply> => {
        try {
            const parsed = requestSchema.safeParse(params);
            if (!parsed.success) return { ok: false, error: 'Invalid subscription login request.' };
            const data = parsed.data;
            if (data.action === 'start') {
                await cancel();
                policySchema.parse(await transport('/subscription/policy'));
                const started = startSchema.parse(await transport('/api/oauth/start', { provider: 'anthropic', subscriptionOnly: true }));
                const state = consentState(started.authorizationUrl);
                flow = { id: started.flowId, url: started.authorizationUrl, state, expiresAt: now() + FLOW_TTL_MS };
                return { ok: true, flowId: flow.id, url: flow.url, status: 'pending' };
            }
            if (!flow || data.flowId !== flow.id) return { ok: false, error: 'This login is no longer active. Start again.' };
            if (data.action === 'cancel') {
                await cancel();
                return { ok: true, status: 'cancelled' };
            }
            if (now() >= flow.expiresAt) {
                await cancel();
                return { ok: false, error: 'This login expired. Start again for a new link.' };
            }
            if (data.action === 'complete') {
                const callbackUrl = normalizeCallback(data.callback, flow.state);
                const result = statusSchema.parse(await transport('/api/oauth/manual-callback', { flowId: flow.id, callbackUrl }));
                if (result.status === 'error') return { ok: false, status: 'error', error: 'Claude could not accept that code. Start again for a new link.' };
            }
            return await status();
        } catch (error) {
            return { ok: false, error: error instanceof SubscriptionLoginError
                ? error.message : 'Subscription login is unavailable on this host. Update Agent LB and try again.' };
        }
    };
    return params => {
        const result = chain.then(() => handle(params));
        chain = result.catch(() => undefined);
        return result;
    };
}

export function registerSubscriptionLoginHandler(manager: RpcHandlerManager): void {
    manager.registerHandler('claude-subscription-login', createSubscriptionLoginHandler());
}
