import { spawn } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { isHappyDaemonProcess } from './controlClient';

describe('isHappyDaemonProcess', () => {
    const children: ReturnType<typeof spawn>[] = [];
    afterEach(() => { for (const c of children.splice(0)) c.kill(); });

    it('recognises a process running `daemon start-sync`', async () => {
        const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 10000)', 'daemon', 'start-sync']);
        children.push(child);
        await new Promise((r) => setTimeout(r, 200));
        expect(isHappyDaemonProcess(child.pid!)).toBe(true);
    });

    it('rejects a PID reused by something else', () => {
        expect(isHappyDaemonProcess(process.pid)).toBe(false);
    });

    it('rejects a PID that is gone', () => {
        expect(isHappyDaemonProcess(2 ** 22 + 7)).toBe(false);
    });
});
