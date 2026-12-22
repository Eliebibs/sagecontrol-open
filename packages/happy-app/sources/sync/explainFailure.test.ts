import { describe, expect, it } from 'vitest';
import { explainFailure, parseRetryAfterSeconds } from './explainFailure';

const NOW = Date.parse('2026-10-31T12:00:00');
const HOUR = 3600_000;

describe('explainFailure', () => {
    it('reports a closed 5-hour window with its reset, ahead of any error text', () => {
        const r = explainFailure({
            raw: 'API Error: Connection error',
            now: NOW,
            usageLimits: { capturedAt: NOW, windows: [{ id: 'five_hour', status: 'rejected', resetsAt: NOW + 2 * HOUR }] },
        });
        expect(r.cause).toBe('usage-limit');
        expect(r.title).toMatch(/^Out of Claude usage until /);
        expect(r.body).toContain('5-hour');
        expect(r.action).toEqual({ label: 'Switch model', kind: 'switchModel' });
        expect(r.resetsAtMs).toBe(NOW + 2 * HOUR);
        expect(r.short).toMatch(/^out of usage · resets /);
    });

    it('names the weekly window', () => {
        const r = explainFailure({
            now: NOW,
            usageLimits: { capturedAt: NOW, windows: [{ id: 'seven_day', utilization: 100, resetsAt: NOW + 30 * HOUR }] },
        });
        expect(r.body).toContain('weekly');
    });

    it('ignores a rejected window whose reset already passed', () => {
        const r = explainFailure({
            now: NOW,
            raw: 'boom',
            usageLimits: { capturedAt: NOW, windows: [{ id: 'five_hour', status: 'rejected', resetsAt: NOW - 1000 }] },
        });
        expect(r.cause).toBe('unknown');
    });

    it('classifies the CLI quota strings as usage limit', () => {
        for (const raw of [
            'Claude AI usage limit reached|1790000000',
            'all accounts cooling down for quota',
            'No available Anthropic accounts: none are selectable',
            'Error: usage limit reached. Limits reset at 2026-08-07T12:00:00Z',
            'quota exceeded',
            'pool exhausted',
        ]) {
            expect(explainFailure({ raw, now: NOW }).cause, raw).toBe('usage-limit');
        }
    });

    it('uses the event reset time for a text-only quota failure', () => {
        const r = explainFailure({ raw: 'usage limit reached', resetAtMs: NOW + HOUR, now: NOW });
        expect(r.title).toMatch(/until /);
        expect(r.resetsAtMs).toBe(NOW + HOUR);
    });

    it('classifies the agent-lb 403 as subscription, not usage', () => {
        const r = explainFailure({
            raw: 'HTTP 403: No safe Claude subscription is available. Extra usage must be disabled on the account.',
            now: NOW,
        });
        expect(r.cause).toBe('subscription');
        expect(r.action?.kind).toBe('openAgentLB');
    });

    it('treats a bare 403 as an account refusal', () => {
        expect(explainFailure({ raw: 'Request failed with status code 403', now: NOW }).cause).toBe('subscription');
    });

    it('classifies a typed 429 as rate limited with a wait', () => {
        const r = explainFailure({ raw: '429 {"type":"error","error":{"type":"rate_limit_error"}} try again in 20s', now: NOW });
        expect(r.cause).toBe('rate-limited');
        expect(r.body).toContain('20s');
        expect(r.action?.kind).toBe('retry');
    });

    it('rate limited without a hint still gives a next step', () => {
        const r = explainFailure({ raw: 'HTTP 429 Too Many Requests', now: NOW });
        expect(r.cause).toBe('rate-limited');
        expect(r.body).toMatch(/Try again/);
    });

    it('classifies overloaded (529)', () => {
        expect(explainFailure({ raw: '{"type":"overloaded_error","message":"Overloaded"}', now: NOW }).cause).toBe('overloaded');
        expect(explainFailure({ raw: 'API Error: 529', now: NOW }).cause).toBe('overloaded');
    });

    it('classifies the unavailable-model string', () => {
        const r = explainFailure({ raw: "The 'gpt-6-asta' model is not supported when using Codex with a ChatGPT account.", now: NOW });
        expect(r.cause).toBe('model-unavailable');
        expect(r.action?.kind).toBe('switchModel');
    });

    it('classifies auth failures', () => {
        expect(explainFailure({ raw: 'authentication_error: invalid x-api-key', now: NOW }).cause).toBe('auth');
        expect(explainFailure({ raw: 'Invalid API key · Please run /login', now: NOW }).cause).toBe('auth');
    });

    it('machine offline wins over a silent session', () => {
        const r = explainFailure({ machineOffline: true, presence: 123, now: NOW });
        expect(r.cause).toBe('machine-offline');
        expect(r.action?.kind).toBe('openMachine');
    });

    it('relay disconnected is a network cause with no action', () => {
        const r = explainFailure({ socketStatus: 'disconnected', now: NOW });
        expect(r.cause).toBe('network');
        expect(r.action).toBeUndefined();
    });

    it('offline presence offers resume', () => {
        const r = explainFailure({ presence: Date.now() - 1000, socketStatus: 'connected', now: NOW });
        expect(r.cause).toBe('agent-offline');
        expect(r.action?.kind).toBe('resume');
    });

    it('classifies provider network errors from launch failures', () => {
        const r = explainFailure({ raw: 'Process exited unexpectedly: connect ECONNREFUSED 127.0.0.1:2455', now: NOW });
        expect(r.cause).toBe('network');
        expect(r.action?.kind).toBe('retry');
    });

    it('unknown shows the raw message verbatim and never says the API is dead', () => {
        const r = explainFailure({ raw: 'Process exited unexpectedly: spawn claude ENOEXEC weird', now: NOW });
        expect(r.cause).toBe('unknown');
        expect(r.body).toBe('Process exited unexpectedly: spawn claude ENOEXEC weird');
        expect(`${r.title} ${r.body}`.toLowerCase()).not.toMatch(/dead|api error/);
    });

    it('unknown with nothing at all stays honest', () => {
        const r = explainFailure({ now: NOW });
        expect(r.cause).toBe('unknown');
        expect(r.body).toBe('No error details were reported.');
    });

    it('uses no em dashes in any copy', () => {
        const samples = [
            { raw: 'usage limit reached' }, { raw: '403' }, { raw: '429' }, { raw: '529' }, { raw: 'ECONNRESET' },
            { machineOffline: true }, { socketStatus: 'error' as const }, { presence: 5 }, { raw: 'x' }, {},
        ];
        for (const s of samples) {
            const r = explainFailure({ ...s, now: NOW });
            expect(`${r.title}${r.body}${r.short}${r.action?.label ?? ''}`).not.toContain('—');
        }
    });
});

describe('parseRetryAfterSeconds', () => {
    it('parses common shapes', () => {
        expect(parseRetryAfterSeconds('try again in 20s')).toBe(20);
        expect(parseRetryAfterSeconds('retry-after: 30')).toBe(30);
        expect(parseRetryAfterSeconds('retry after 2 minutes')).toBe(120);
        expect(parseRetryAfterSeconds('nothing here')).toBeNull();
    });
});
