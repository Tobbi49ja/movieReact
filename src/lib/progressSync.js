const STORAGE_KEY = 'tobbihub_continue_watching';
const OWNER_KEY = 'tobbihub_cw_owner';
const TOKEN_KEY = 'tobbihub_token';

const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL ||
  (import.meta.env.DEV
    ? 'http://localhost:3001'
    : 'https://moviereact-zzye.onrender.com');

function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || null;
  } catch {
    return null;
  }
}

function authHeaders() {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request(path, opts = {}) {
  const res = await fetch(`${BACKEND_URL}/api/progress${path}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
      ...(opts.headers || {}),
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Local item shape: { id, title, poster, mediaType, season, episode, progress, timestamp }
function toServer(item) {
  return {
    mediaType: item.mediaType,
    tmdbId: Number(item.id),
    season: item.season || 0,
    episode: item.episode || 0,
    title: item.title || '',
    poster: item.poster || '',
    positionSec: 0,
    durationSec: 0,
    watchedAt: item.timestamp || Date.now(),
  };
}

function toLocal(server) {
  return {
    id: server.tmdbId,
    title: server.title,
    poster: server.poster,
    mediaType: server.mediaType,
    season: server.season || 0,
    episode: server.episode || 0,
    progress: server.positionSec || 0,
    timestamp: new Date(server.watchedAt).getTime(),
  };
}

async function fetchServerItems() {
  const data = await request('/');
  return Array.isArray(data.data) ? data.data : [];
}

export async function putServerItem(item) {
  await request('/', { method: 'PUT', body: JSON.stringify(toServer(item)) });
}

export async function deleteServerItem(id, mediaType) {
  await request(`/${mediaType}/${id}`, { method: 'DELETE' });
}

export async function deleteAllServerItems() {
  await request('/', { method: 'DELETE' });
}

export async function mergeServerItems(items) {
  const payload = items.map(toServer);
  await request('/merge', { method: 'POST', body: JSON.stringify({ items: payload }) });
}

function collapseServerItems(serverItems) {
  const byKey = new Map();
  for (const s of serverItems) {
    const local = toLocal(s);
    const key = `${local.mediaType}:${local.id}`;
    const existing = byKey.get(key);
    if (!existing || local.timestamp > existing.timestamp) {
      byKey.set(key, local);
    }
  }
  return Array.from(byKey.values())
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
    .slice(0, 100);
}

export async function syncOnAuth(userId) {
  if (!userId) return null;
  const userIdStr = String(userId);

  try {
    const owner = localStorage.getItem(OWNER_KEY);
    let localItems = [];
    try {
      localItems = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      if (!Array.isArray(localItems)) localItems = [];
    } catch {
      localItems = [];
    }

    if (owner && owner !== userIdStr) {
      // another user owns the local data: discard it, never merge
      localStorage.removeItem(STORAGE_KEY);
      localStorage.setItem(OWNER_KEY, userIdStr);
      const serverItems = await fetchServerItems();
      const merged = collapseServerItems(serverItems);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      return merged;
    } else if (!owner) {
      // guest: merge all local items
      await mergeServerItems(localItems);
    } else {
      // same owner: merge only dirty items
      const dirty = localItems.filter((i) => i.dirty);
      await mergeServerItems(dirty);
    }

    // only after merge succeeds: GET, replace local with server items, set owner
    const serverItems = await fetchServerItems();
    const merged = collapseServerItems(serverItems);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    localStorage.setItem(OWNER_KEY, userIdStr);
    return merged;
  } catch (err) {
    // on any failure keep local data
    return null;
  }
}

export function clearOnLogout() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {}
  try {
    localStorage.removeItem(OWNER_KEY);
  } catch {}
}
