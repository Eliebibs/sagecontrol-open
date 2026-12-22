import { z } from 'zod';
import { machineBash } from '@/sync/ops';

export type ProviderScope = 'all' | 'openai' | 'anthropic';
const optionalNumber = z.number().nullable().optional();
const optionalText = z.string().nullable().optional();
const windowSchema = z.object({
    remainingPercent: optionalNumber, remainingCredits: optionalNumber,
    capacityCredits: optionalNumber, resetAt: optionalText,
}).nullable();
export const summarySchema = z.object({
    primaryWindow: windowSchema, secondaryWindow: windowSchema,
    monthlyWindow: windowSchema.optional(),
    cost: z.object({ totalUsd7d: z.number() }),
    metrics: z.object({ requests7d: z.number(), errorRate7d: z.number() }),
});
export const accountsSchema = z.object({ accounts: z.array(z.object({
    accountId: z.string(), provider: z.string(), email: z.string(),
    displayName: optionalText, planType: z.string(), status: z.string(),
    usage: z.object({ primaryRemainingPercent: optionalNumber, secondaryRemainingPercent: optionalNumber }).nullable(),
    resetAtPrimary: optionalText, resetAtSecondary: optionalText,
    windowMinutesPrimary: optionalNumber, lastRefreshAt: optionalText,
    fableEligible: z.boolean().nullable().optional(), routingPolicy: optionalText,
    deactivationReason: optionalText,
    subscription: z.object({ status: optionalText }).nullable().optional(),
    additionalQuotas: z.array(z.object({ quotaKey: z.string(),
        primaryWindow: z.object({ usedPercent: optionalNumber, resetAt: optionalNumber,
            windowMinutes: optionalNumber }).nullable().optional(),
    })).nullable().optional(),
})) });
export const requestsSchema = z.object({ requests: z.array(z.object({
    requestedAt: z.string(), accountId: optionalText, requestId: optionalText,
    model: z.string(), status: z.string(), errorMessage: optionalText,
})) });
export type PoolWindow = z.infer<typeof windowSchema>;
export type AgentLBAccount = z.infer<typeof accountsSchema>['accounts'][number];
export type AgentLBSnapshot = {
    summary: z.infer<typeof summarySchema>;
    accounts: AgentLBAccount[];
    requests: z.infer<typeof requestsSchema>['requests'];
};

export function agentLBCommand(path: string, method: 'GET' | 'POST' = 'GET'): string {
    const read = /^\/api\/(accounts|usage\/summary(?:\?provider=(?:openai|anthropic))?|request-logs\?limit=20&includeTotal=false)$/;
    const write = /^\/api\/accounts\/[a-zA-Z0-9_-]+\/(pause|reactivate)$/;
    if (!(method === 'GET' ? read : write).test(path)) throw new Error('Unsupported Agent LB request');
    return `curl --noproxy '*' --connect-timeout 3 --max-time 12 --silent --show-error --fail -X ${method} 'http://127.0.0.1:2455${path}'`;
}

async function request(machineId: string, path: string, method: 'GET' | 'POST' = 'GET'): Promise<unknown> {
    const result = await machineBash(machineId, agentLBCommand(path, method), '/');
    if (!result.success || result.exitCode !== 0) {
        if (result.stderr?.includes('401') || result.stderr?.includes('403')) {
            throw new Error('Agent LB requires dashboard authentication on this host. Its local API must be accessible to the host daemon.');
        }
        throw new Error('Cannot reach Agent LB on this host. Check that Agent LB and the sageControl daemon are running, or choose another host.');
    }
    if (method === 'POST' && !result.stdout.trim()) return null;
    try { return JSON.parse(result.stdout); }
    catch { throw new Error('Agent LB returned an invalid response. Check the service on this host.'); }
}

export async function loadAgentLB(machineId: string, scope: ProviderScope): Promise<AgentLBSnapshot> {
    const suffix = scope === 'all' ? '' : `?provider=${scope}`;
    const [summary, accounts, requests] = await Promise.all([
        request(machineId, `/api/usage/summary${suffix}`),
        request(machineId, '/api/accounts'),
        request(machineId, '/api/request-logs?limit=20&includeTotal=false'),
    ]);
    return {
        summary: summarySchema.parse(summary),
        accounts: accountsSchema.parse(accounts).accounts,
        requests: requestsSchema.parse(requests).requests,
    };
}

export async function setAgentLBAccountPaused(machineId: string, accountId: string, paused: boolean): Promise<void> {
    await request(machineId, `/api/accounts/${accountId}/${paused ? 'pause' : 'reactivate'}`, 'POST');
}
