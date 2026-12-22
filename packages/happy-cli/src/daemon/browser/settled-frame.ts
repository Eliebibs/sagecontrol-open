export const SETTLED_FRAME_DELAY_MS = 180;

interface SettledFrameOptions {
    current: () => boolean;
    capture: () => Promise<Buffer>;
    deliver: (data: Buffer) => void;
}

export class SettledFrameCapture {
    private timer: ReturnType<typeof setTimeout> | null = null;
    private lastStream: Buffer | null = null;
    private lastChangeAt = 0;
    private revision = 0;
    private inFlight = false;
    private disposed = false;

    constructor(private readonly options: SettledFrameOptions) { }

    stream(data: Buffer): void {
        if (!this.current() || this.lastStream?.equals(data)) return;
        this.lastStream = data;
        this.lastChangeAt = Date.now();
        this.revision += 1;
        this.options.deliver(data);
        this.schedule();
    }

    dispose(): void {
        this.disposed = true;
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
        this.lastStream = null;
    }

    private current(): boolean { return !this.disposed && this.options.current(); }

    private schedule(): void {
        if (this.timer) clearTimeout(this.timer);
        const remaining = Math.max(0, SETTLED_FRAME_DELAY_MS - (Date.now() - this.lastChangeAt));
        this.timer = setTimeout(() => { this.timer = null; void this.capture(); }, remaining);
        this.timer.unref?.();
    }

    private async capture(): Promise<void> {
        if (!this.current() || this.inFlight) return;
        this.inFlight = true;
        const revision = this.revision;
        try {
            const data = await this.options.capture();
            if (this.current() && this.revision === revision) this.options.deliver(data);
        } catch {  }
        finally {
            this.inFlight = false;
            if (this.current() && this.revision !== revision && !this.timer) this.schedule();
        }
    }
}
