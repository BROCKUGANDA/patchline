/**
 * In-process TTL cache (T-050). Hot reads (overview, search, loom) can ride
 * this with explicit invalidation on writes. Swap for Redis behind the same
 * interface in multi-instance deployments — callers must not depend on hits.
 */
export class TtlCache {
  private readonly store = new Map<string, { value: unknown; expiresAt: number }>();

  constructor(private readonly maxEntries = 1000) {}

  get<T>(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  set(key: string, value: unknown, ttlMs: number): void {
    if (this.store.size >= this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) this.store.delete(oldest);
    }
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  /** Returns cached value or computes, stores and returns it. */
  async getOrSet<T>(key: string, ttlMs: number, compute: () => Promise<T>): Promise<T> {
    const hit = this.get<T>(key);
    if (hit !== undefined) return hit;
    const value = await compute();
    this.set(key, value, ttlMs);
    return value;
  }

  invalidate(keyOrPrefix: string): number {
    let removed = 0;
    for (const key of [...this.store.keys()]) {
      if (key === keyOrPrefix || key.startsWith(`${keyOrPrefix}:`)) {
        this.store.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  clear(): void {
    this.store.clear();
  }

  get size(): number {
    return this.store.size;
  }
}

/** Process-wide cache singleton (per API instance). */
export const appCache = new TtlCache();
