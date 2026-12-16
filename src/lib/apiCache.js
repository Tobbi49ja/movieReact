const CACHE_VERSION = 12; // bump with android versionCode
const PREFIX = `tb_cache_v${CACHE_VERSION}_`;

let swept = false;

function sweepOldCache() {
  if (swept) return;
  swept = true;
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("tb_cache_") && !k.startsWith(PREFIX)) keys.push(k);
    }
    for (const k of keys) localStorage.removeItem(k);
  } catch {}
}

function cacheKey(key) {
  return `${PREFIX}${key}`;
}

function readEntry(key) {
  sweepOldCache();
  try {
    const raw = localStorage.getItem(cacheKey(key));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.ts === undefined) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeEntry(key, value, ttlMs) {
  sweepOldCache();
  try {
    localStorage.setItem(cacheKey(key), JSON.stringify({ value, ts: Date.now(), ttlMs }));
  } catch {}
}

export async function cachedGet(key, fetcher, { ttlMs = 0 } = {}) {
  const entry = readEntry(key);
  const fresh = entry && ttlMs > 0 && Date.now() - entry.ts < ttlMs;

  // Stale-while-revalidate: return cached value at once if present.
  if (entry) {
    // Refresh in the background (do not await).
    (async () => {
      try {
        const freshValue = await fetcher();
        writeEntry(key, freshValue, ttlMs);
      } catch {
        // ignore background refresh failures; keep stale value
      }
    })();
    if (fresh) return entry.value;
  }

  // No usable cache: await the fetcher.
  try {
    const value = await fetcher();
    writeEntry(key, value, ttlMs);
    return value;
  } catch (err) {
    // Fetcher failed: return stale cache if any, else rethrow.
    if (entry) return entry.value;
    throw err;
  }
}
