class MemoryCache {
  constructor(maxEntries = 300) {
    this.maxEntries = maxEntries;
    this.store = new Map();
    this.stats = { hits: 0, misses: 0, sets: 0, invalidations: 0 };
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) {
      this.stats.misses++;
      return undefined;
    }
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      this.stats.misses++;
      return undefined;
    }
    // Refresh LRU order
    this.store.delete(key);
    this.store.set(key, entry);
    this.stats.hits++;
    return entry.value;
  }

  set(key, value, ttlSeconds = 90) {
    if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) this.store.delete(oldestKey);
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + Math.max(5, ttlSeconds) * 1000,
    });
    this.stats.sets++;
  }

  invalidatePrefix(prefix) {
    let removed = 0;
    for (const k of this.store.keys()) {
      if (k.startsWith(prefix)) {
        this.store.delete(k);
        removed++;
      }
    }
    this.stats.invalidations += removed;
    return removed;
  }

  flush() {
    const count = this.store.size;
    this.store.clear();
    this.stats.invalidations += count;
    return count;
  }

  getStats() {
    const total = this.stats.hits + this.stats.misses;
    return {
      ...this.stats,
      entries: this.store.size,
      hit_rate: total > 0 ? Number(((this.stats.hits / total) * 100).toFixed(1)) : 0,
    };
  }
}

module.exports = new MemoryCache(400);
