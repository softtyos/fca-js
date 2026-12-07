/**
 * Centralized per-instance timer & sleep registry.
 * Calling clearAll() guarantees zero leaked timeouts, intervals, or pending sleeps.
 */
export class TimerRegistry {
  private readonly timeouts = new Set<ReturnType<typeof setTimeout>>();
  private readonly intervals = new Set<ReturnType<typeof setInterval>>();
  private readonly sleepResolvers = new Set<() => void>();
  private destroyed = false;

  public setTimeout(fn: () => void, ms: number): ReturnType<typeof setTimeout> | undefined {
    if (this.destroyed) return undefined;
    const handle = setTimeout(() => {
      this.timeouts.delete(handle);
      if (!this.destroyed) {
        fn();
      }
    }, ms);
    this.timeouts.add(handle);
    return handle;
  }

  public clearTimeout(handle?: ReturnType<typeof setTimeout>): void {
    if (!handle) return;
    clearTimeout(handle);
    this.timeouts.delete(handle);
  }

  public setInterval(fn: () => void, ms: number): ReturnType<typeof setInterval> | undefined {
    if (this.destroyed) return undefined;
    const handle = setInterval(() => {
      if (!this.destroyed) {
        fn();
      }
    }, ms);
    this.intervals.add(handle);
    return handle;
  }

  public clearInterval(handle?: ReturnType<typeof setInterval>): void {
    if (!handle) return;
    clearInterval(handle);
    this.intervals.delete(handle);
  }

  public sleep(ms: number): Promise<void> {
    if (this.destroyed) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        this.sleepResolvers.delete(done);
        resolve();
      };
      this.sleepResolvers.add(done);
      this.setTimeout(done, ms);
    });
  }

  public get activeCount(): number {
    return this.timeouts.size + this.intervals.size;
  }

  public clearAll(): void {
    for (const t of this.timeouts) {
      clearTimeout(t);
    }
    this.timeouts.clear();

    for (const i of this.intervals) {
      clearInterval(i);
    }
    this.intervals.clear();

    for (const resolve of this.sleepResolvers) {
      resolve();
    }
    this.sleepResolvers.clear();
  }

  public destroy(): void {
    this.destroyed = true;
    this.clearAll();
  }
}
