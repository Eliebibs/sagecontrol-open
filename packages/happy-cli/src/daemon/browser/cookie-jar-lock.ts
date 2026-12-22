import { closeSync, openSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';

const LOCK_WAIT_MS = 5_000;
const LOCK_POLL_MS = 20;
const ORPHAN_LOCK_MS = 30_000;

function code(error: unknown): string | undefined {
    return error && typeof error === 'object' && 'code' in error ? String(error.code) : undefined;
}

function removeOrphan(path: string): void {
    try {
        const owner = Number(readFileSync(path, 'utf8'));
        if (Number.isSafeInteger(owner) && owner > 0) {
            try { process.kill(owner, 0); return; }
            catch (error) { if (code(error) !== 'ESRCH') return; }
        } else if (Date.now() - statSync(path).mtimeMs < ORPHAN_LOCK_MS) return;
        unlinkSync(path);
    } catch {  }
}

export async function withCookieJarLock<T>(jarPath: string, mutate: () => T): Promise<T> {
    const path = `${jarPath}.lock`;
    const deadline = Date.now() + LOCK_WAIT_MS;
    let descriptor: number;
    while (true) {
        try { descriptor = openSync(path, 'wx', 0o600); break; }
        catch (error) {
            if (code(error) !== 'EEXIST') throw new Error('Shared browser login jar is not writable');
            removeOrphan(path);
            if (Date.now() >= deadline) throw new Error('Shared browser login jar is busy. Try again shortly.');
            await new Promise((resolve) => setTimeout(resolve, LOCK_POLL_MS));
        }
    }
    try {
        writeFileSync(descriptor, String(process.pid));
        return mutate();
    } finally {
        closeSync(descriptor);
        try { unlinkSync(path); } catch {  }
    }
}
