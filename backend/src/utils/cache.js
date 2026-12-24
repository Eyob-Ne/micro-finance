/**
 * Lightweight in-memory TTL cache for frequently requested, non-sensitive reference data
 * (e.g., loan products, branches). Invalidated explicitly on mutations.
 */
const store = new Map();

export const getCache = (key) => {
  const entry = store.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    store.delete(key);
    return null;
  }
  return entry.value;
};

export const setCache = (key, value, ttlMs = 60_000) => {
  store.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  });
};

export const invalidateCache = (prefix) => {
  if (!prefix) {
    store.clear();
    return;
  }
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) {
      store.delete(key);
    }
  }
};

export default { getCache, setCache, invalidateCache };
