import { describe, expect, it, vi, beforeEach } from 'vitest';
const query = vi.hoisted(() => vi.fn());
vi.mock('@/claude/subscription-preflight', () => ({ assertSubscriptionRouting: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({ query }));
import { summarizeProviderHistory } from './summarize';
function result(value: Record<string, unknown>) {
    return (async function* () { yield { type: 'result', subtype: 'success', ...value }; })();
}
beforeEach(() => query.mockReset());
describe('isolated history summarization', () => {
    it('uses structured output even when prose answers a historical request', async () => {
        query.mockImplementation(() => result({ result: 'Yes, build the ranker.', structured_output: { summary: 'User requested ranker; implementation remains pending.' } }));
        expect(JSON.parse((await summarizeProviderHistory('historical data'))!).summary).toContain('pending');
        expect(query.mock.calls[0][0].options).toMatchObject({ tools: [], settingSources: [], strictMcpConfig: true, persistSession: false, outputFormat: { type: 'json_schema' } });
        expect(query.mock.calls[0][0].options.env).toMatchObject({ ANTHROPIC_BASE_URL: 'http://127.0.0.1:2455/subscription', ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: 'sagecontrol-subscription-only' });
    });
    it('retries prose and malformed JSON with identical input', async () => {
        query.mockImplementationOnce(() => result({ result: 'Yes, exactly — reorder the same pool.' }))
            .mockImplementationOnce(() => result({ result: '{"summary":' }))
            .mockImplementationOnce(() => result({ structured_output: { summary: 'Preserved requirements' } }));
        expect(await summarizeProviderHistory('same history')).toBe('{"summary":"Preserved requirements"}');
        expect(query.mock.calls.every(([args]) => args.prompt === 'same history')).toBe(true);
    });
    it('retries execution errors and oversized results, then fails closed', async () => {
        query.mockImplementationOnce(() => { throw new Error('network'); })
            .mockImplementationOnce(() => result({ structured_output: { summary: 'x'.repeat(25000) } }))
            .mockImplementationOnce(() => result({ subtype: 'error_max_turns' }));
        await expect(summarizeProviderHistory('history')).rejects.toThrow('after 3 attempts');
        expect(query).toHaveBeenCalledTimes(3);
    });
});
