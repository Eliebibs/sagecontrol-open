import { describe, it, expect, vi } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { killDaemonSessionTree, killVerifiedSessionTree } from './sessionProcessTree';

const isAlive = (pid: number): boolean => {
    try { process.kill(pid, 0); return true; } catch { return false; }
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function spawnWrapperTree(): Promise<{ wrapper: ChildProcess; browserPid: number }> {
    const wrapper = spawn(process.execPath, ['-e', `
        // Grandchild: default signal disposition — dies on SIGTERM if it gets one.
        const browser = require('child_process').spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' });
        // Wrapper deliberately does NOT propagate SIGTERM (the failure condition).
        process.on('SIGTERM', () => {});
        process.stdout.write(JSON.stringify({ browser: browser.pid }) + '\\n');
        setInterval(() => {}, 1000);
    `], { detached: true, stdio: ['ignore', 'pipe', 'ignore'] });

    const browserPid: number = await new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('wrapper never reported browser pid')), 5000);
        wrapper.stdout!.on('data', (d) => {
            try { const p = JSON.parse(d.toString().trim()).browser; clearTimeout(t); resolve(p); } catch {  }
        });
    });
    return { wrapper, browserPid };
}

function hardReap(wrapper: ChildProcess, browserPid: number) {
    if (wrapper.pid !== undefined) { try { process.kill(-wrapper.pid, 'SIGKILL'); } catch {} try { process.kill(wrapper.pid, 'SIGKILL'); } catch {} }
    try { process.kill(browserPid, 'SIGKILL'); } catch {}
}

describe('killDaemonSessionTree', () => {
    it('supports a birth-token verified externally launched process group', () => {
        const signal = vi.fn();
        const result = killVerifiedSessionTree({
            pid: 321,
            expectedStartToken: 'birth-token',
            captureStartToken: () => 'birth-token',
            listGroupMembers: () => [321, 322],
            signal,
        }, 200);

        expect(result).toBe(true);
        expect(signal).toHaveBeenCalledWith(321, 'SIGTERM');
        expect(signal).toHaveBeenCalledWith(322, 'SIGTERM');
    });

    it('reaps the whole process group — the wrapper AND its browser descendant', async () => {
        const { wrapper, browserPid } = await spawnWrapperTree();
        try {
            expect(isAlive(wrapper.pid!)).toBe(true);
            expect(isAlive(browserPid)).toBe(true);

            killDaemonSessionTree(wrapper, 200);

            await sleep(400);
            expect(isAlive(browserPid), 'browser descendant should be reaped, not orphaned').toBe(false);

            await sleep(300);
            expect(isAlive(wrapper.pid!), 'wrapper should be reaped by the SIGKILL backstop').toBe(false);
        } finally {
            hardReap(wrapper, browserPid);
        }
    });

    it('falls back to a single-process kill when the pid is not a group leader', async () => {
        const child = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' });
        try {
            await sleep(100);
            expect(isAlive(child.pid!)).toBe(true);
            expect(() => killDaemonSessionTree(child, 200)).not.toThrow();
            await sleep(400);
            expect(isAlive(child.pid!)).toBe(false);
        } finally {
            try { process.kill(child.pid!, 'SIGKILL'); } catch {}
        }
    });

    it('does not send delayed SIGKILL after the original child has exited', async () => {
        vi.useFakeTimers();
        try {
            const fakeChild = {
                pid: 123,
                exitCode: null,
                signalCode: null,
                kill: vi.fn(),
            } as unknown as ChildProcess;
            let isAlive = true;
            const signal = vi.fn((_pid: number, signalName: NodeJS.Signals) => {
                if (signalName === 'SIGTERM') {
                    isAlive = false;
                    Object.defineProperty(fakeChild, 'exitCode', { value: 0, configurable: true });
                }
            });

            killDaemonSessionTree(fakeChild, 200, {
                captureStartToken: () => isAlive ? 'birth-token' : null,
                listGroupMembers: () => [123],
                signal,
            });
            await vi.advanceTimersByTimeAsync(200);

            expect(signal).toHaveBeenCalledTimes(1);
            expect(signal).toHaveBeenCalledWith(123, 'SIGTERM');
        } finally {
            vi.useRealTimers();
        }
    });

    it('reports failure when the owned process is still alive after signal delivery fails', () => {
        const fakeChild = {
            pid: 123,
            exitCode: null,
            signalCode: null,
            kill: vi.fn(),
        } as unknown as ChildProcess;

        const result = killDaemonSessionTree(fakeChild, 200, {
            captureStartToken: () => 'birth-token',
            listGroupMembers: () => [123],
            signal: () => { throw new Error('EPERM'); },
        });

        expect(result).toBe(false);
    });
});
