export class MachineEncryptionReadiness<T> {
    private waiters = new Map<string, Set<(value: T) => void>>();

    wait(machineId: string, getCurrent: () => T | null, timeoutMs: number): Promise<T | null> {
        const current = getCurrent();
        if (current) return Promise.resolve(current);

        return new Promise(resolve => {
            let timer: ReturnType<typeof setTimeout>;
            const waiter = (value: T) => {
                clearTimeout(timer);
                resolve(value);
            };
            const machineWaiters = this.waiters.get(machineId) ?? new Set();
            machineWaiters.add(waiter);
            this.waiters.set(machineId, machineWaiters);

            timer = setTimeout(() => {
                machineWaiters.delete(waiter);
                if (machineWaiters.size === 0) this.waiters.delete(machineId);
                resolve(null);
            }, timeoutMs);
        });
    }

    resolve(machineId: string, value: T): void {
        const machineWaiters = this.waiters.get(machineId);
        if (!machineWaiters) return;
        this.waiters.delete(machineId);
        machineWaiters.forEach(resolve => resolve(value));
    }

    pendingCount(): number {
        return this.waiters.size;
    }
}
