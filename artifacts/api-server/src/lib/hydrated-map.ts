/**
 * HydratedMap — a Map<K, V> that can fill itself from a backing store
 * (OPT-1/ARCH-004 cache unification).
 *
 * Mirrors the plain-Map API used by the six lib caches (get/has/set/
 * delete/values/keys/entries) so existing call sites stay byte-identical,
 * and adds two hydration primitives that replace the hand-rolled
 * per-module flags (module-level `hydrated` booleans, `ledgerHydrated`
 * sets, `tournamentHydratedSeason` guards):
 *
 *   getOrHydrate(key, loader?) — per-key hydrate-on-miss. Exactly once
 *     per key: marks the key hydrated FIRST (so a concurrent re-entrant
 *     call cannot double-load), runs the loader (falling back to the
 *     constructor callback), and stores the result unless undefined.
 *     Pass a per-call loader when hydration needs the currently cached
 *     value (e.g. the ledger merge) or must run module-specific logic.
 *
 *   hydrateAll(load) — one-shot bulk hydration (module-global "warm the
 *     whole cache from the DB" pattern). The flag flips before the load
 *     starts, matching the previous set-flag-then-await semantics.
 *
 * No TTLs, no sweeping, no behavior change: this is storage unification
 * only, giving the caches one place to grow eviction/sweeper support.
 */
export class HydratedMap<V> {
  private readonly store = new Map<string, V>();
  private readonly hydratedKeys = new Set<string>();
  private hydratedAll = false;

  constructor(private readonly hydrateKey?: (key: string) => Promise<V | undefined>) {}

  // ---- Map-mirroring sync API -------------------------------------------

  get(key: string): V | undefined {
    return this.store.get(key);
  }

  has(key: string): boolean {
    return this.store.has(key);
  }

  set(key: string, value: V): this {
    this.store.set(key, value);
    return this;
  }

  delete(key: string): boolean {
    this.hydratedKeys.add(key); // a deleted key counts as known
    return this.store.delete(key);
  }

  get size(): number {
    return this.store.size;
  }

  keys(): IterableIterator<string> {
    return this.store.keys();
  }

  values(): IterableIterator<V> {
    return this.store.values();
  }

  entries(): IterableIterator<[string, V]> {
    return this.store.entries();
  }

  [Symbol.iterator](): IterableIterator<[string, V]> {
    return this.store[Symbol.iterator]();
  }

  // ---- Hydration ---------------------------------------------------------

  async getOrHydrate(
    key: string,
    loader?: (key: string, current: V | undefined) => Promise<V | undefined>,
  ): Promise<V | undefined> {
    if (this.store.has(key) || this.hydratedKeys.has(key)) return this.store.get(key);
    this.hydratedKeys.add(key);
    const current = this.store.get(key);
    const value = loader
      ? await loader(key, current)
      : this.hydrateKey
        ? await this.hydrateKey(key)
        : undefined;
    if (value !== undefined) this.store.set(key, value);
    return this.store.get(key);
  }

  async hydrateAll(load: () => Promise<Iterable<[string, V]>>): Promise<void> {
    if (this.hydratedAll) return;
    this.hydratedAll = true;
    for (const [key, value] of await load()) {
      this.store.set(key, value);
    }
  }
}
