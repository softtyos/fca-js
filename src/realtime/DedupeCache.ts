/**
 * Bounded LRU + TTL deduplication cache for incoming MQTT message IDs.
 * Prevents duplicate message delivery across reconnects without unbounded memory growth.
 */
export class DedupeCache {
  private readonly maxSize: number;
  private readonly ttlMs: number;
  private readonly store = new Map<string, number>();

  constructor(maxSize = 2000, ttlMs = 10 * 60 * 1000) {
    this.maxSize = Math.max(1, maxSize);
    this.ttlMs = Math.max(1000, ttlMs);
  }

  /**
   * Returns true if the key was already seen within TTL; otherwise records it and returns false.
   */
  public hasOrAdd(key: string): boolean {
    if (!key) return false;
    const now = Date.now();
    const existing = this.store.get(key);

    if (existing !== undefined) {
      if (now - existing < this.ttlMs) {
        // Refresh LRU order
        this.store.delete(key);
        this.store.set(key, existing);
        return true;
      }
      this.store.delete(key);
    }

    this.store.set(key, now);

    // Evict oldest entries if over capacity
    while (this.store.size > this.maxSize) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      } else {
        break;
      }
    }

    return false;
  }

  public get size(): number {
    return this.store.size;
  }

  public clear(): void {
    this.store.clear();
  }
}
