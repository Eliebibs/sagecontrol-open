export class LatestVersionCache<T> {
    private readonly entries = new Map<string, { version: number; data: T }>();

    constructor(private readonly maxEntities: number) {}

    get size(): number { return this.entries.size; }

    get(id: string, version: number): T | undefined {
        const entry = this.entries.get(id);
        if (!entry || entry.version !== version) return undefined;
        this.entries.delete(id);
        this.entries.set(id, entry);
        return entry.data;
    }

    set(id: string, version: number, data: T): void {
        const current = this.entries.get(id);
        if (current && current.version > version) return;
        this.entries.delete(id);
        this.entries.set(id, { version, data });
        if (this.entries.size > this.maxEntities) {
            this.entries.delete(this.entries.keys().next().value!);
        }
    }

    delete(id: string): void { this.entries.delete(id); }
    clear(): void { this.entries.clear(); }
}
