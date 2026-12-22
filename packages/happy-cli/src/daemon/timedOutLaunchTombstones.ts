export class TimedOutLaunchTombstones {
  private readonly pids = new Set<number>();

  constructor(private readonly ttlMs: number = 60_000) {}

  remember(pid: number): void {
    this.pids.add(pid);
    const timer = setTimeout(() => this.pids.delete(pid), this.ttlMs);
    timer.unref?.();
  }

  has(pid: number): boolean {
    return this.pids.has(pid);
  }
}
