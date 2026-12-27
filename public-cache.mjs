// Process-local public data only. Never store sessions, profiles or credentials here.
export function publicCache({
  now = Date.now,
  fresh = 300000,
  stale = 1800000,
  maxEntries = 128,
  concurrency = 4,
  maxQueue = 1024,
  copyForReader = structuredClone,
} = {}) {
  const entries = new Map();
  let active = 0;
  const queue = [];
  async function run(load) {
    if (active >= concurrency) {
      if (queue.length >= maxQueue)
        throw Object.assign(Error("Public feed is busy. Please retry shortly."), {localStatus:503, retryAt:now()+10000});
      await new Promise((resolve) => queue.push(resolve));
    } else active++;
    try {
      return await load();
    } finally {
      const next = queue.shift();
      if (next) next();
      else active--;
    }
  }
  function refresh(key, entry, load) {
    entry.pending = run(load)
      .then((value) => {
        entry.value = structuredClone(value);
        entry.at = now();
        entry.retry = 0;
        return entry.value;
      })
      .catch((error) => {
        entry.retry = now() + 30000;
        if (entry.value === undefined) entries.delete(key);
        entry.error = error;
        throw error;
      })
      .finally(() => {
        entry.pending = null;
      });
    return entry.pending;
  }
  return async (key, load) => {
    let entry = entries.get(key);
    if (!entry) {
      if (entries.size >= maxEntries) {
        const oldest = [...entries].find(([, e]) => !e.pending);
        if (!oldest) throw Object.assign(Error("Public feed is busy. Please retry shortly."), {localStatus:503, retryAt:now()+10000});
        entries.delete(oldest[0]);
      }
      entry = { at: 0, retry: 0 };
      entries.set(key, entry);
    }
    if (entry.value !== undefined && now() - entry.at < stale) {
      const outdated = now() - entry.at >= fresh;
      if (outdated && !entry.pending && now() >= entry.retry)
        void refresh(key, entry, load).catch(() => {});
      return {
        value: copyForReader(entry.value),
        stale: outdated,
        updatedAt: entry.at,
      };
    }
    if (now() < entry.retry && !entry.pending) throw entry.error;
    const value = await (entry.pending || refresh(key, entry, load));
    return { value: copyForReader(value), stale: false, updatedAt: entry.at };
  };
}
