import { beforeEach, describe, expect, it, vi } from 'vitest';
import { agentLBCommand, loadAgentLB, setAgentLBAccountPaused } from './agent-lb-api';
import { machineBash } from '@/sync/ops';

vi.mock('@/sync/ops', () => ({ machineBash: vi.fn() }));
const bash = vi.mocked(machineBash);
const success = (value: unknown) => ({ success: true, exitCode: 0, stdout: JSON.stringify(value), stderr: '' });

describe('Agent LB encrypted host bridge', () => {
    beforeEach(() => vi.resetAllMocks());

    it('limits shell requests to fixed loopback endpoints and bypasses inherited proxies', () => {
        expect(agentLBCommand('/api/accounts')).toContain("--noproxy '*'");
        expect(agentLBCommand('/api/accounts')).toContain("'http://127.0.0.1:2455/api/accounts'");
        for (const path of ['/api/accounts/a\'$(touch /tmp/oops)/pause', '/api/accounts/../../settings/pause', '/api/settings']) {
            expect(() => agentLBCommand(path, 'POST')).toThrow('Unsupported');
        }
        expect(() => agentLBCommand('/api/accounts/a/pause')).toThrow('Unsupported');
        expect(() => agentLBCommand('/api/accounts', 'POST')).toThrow('Unsupported');
    });

    it('fetches all menu-bar sources from the chosen remote host and scopes summary', async () => {
        bash.mockImplementation(async (_host, command) => {
            if (command.includes('/usage/summary')) return success({ primaryWindow: null, secondaryWindow: null,
                cost: { totalUsd7d: 4 }, metrics: { requests7d: 2, errorRate7d: 0 } });
            if (command.includes('/request-logs')) return success({ requests: [] });
            return success({ accounts: [] });
        });
        const result = await loadAgentLB('remote-mini', 'anthropic');
        expect(result.accounts).toEqual([]);
        expect(bash).toHaveBeenCalledTimes(3);
        expect(bash.mock.calls.every(([host, , cwd]) => host === 'remote-mini' && cwd === '/')).toBe(true);
        expect(bash.mock.calls.some(([, command]) => command.includes('/usage/summary?provider=anthropic'))).toBe(true);
    });

    it('surfaces an unreachable service and dashboard auth instead of returning empty live data', async () => {
        bash.mockResolvedValue({ success: false, exitCode: 7, stdout: '', stderr: 'Connection refused' });
        await expect(loadAgentLB('mini', 'all')).rejects.toThrow('Cannot reach Agent LB');
        bash.mockResolvedValue({ success: false, exitCode: 22, stdout: '', stderr: 'curl: (22) 401' });
        await expect(loadAgentLB('mini', 'all')).rejects.toThrow('authentication');
    });

    it('rejects malformed responses', async () => {
        bash.mockResolvedValue({ success: true, exitCode: 0, stdout: '<html>login</html>', stderr: '' });
        await expect(loadAgentLB('mini', 'all')).rejects.toThrow('invalid response');
    });

    it('posts pause and reactivate to the selected account, accepting empty success responses', async () => {
        bash.mockResolvedValue({ success: true, exitCode: 0, stdout: '', stderr: '' });
        await setAgentLBAccountPaused('mini', 'account_123-abc', true);
        await setAgentLBAccountPaused('mini', 'account_123-abc', false);
        expect(bash.mock.calls[0]).toEqual(['mini', agentLBCommand('/api/accounts/account_123-abc/pause', 'POST'), '/']);
        expect(bash.mock.calls[1]).toEqual(['mini', agentLBCommand('/api/accounts/account_123-abc/reactivate', 'POST'), '/']);
    });
});
