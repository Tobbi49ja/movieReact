import { getDownloads } from './downloads';
import { getResumePositions } from './downloader';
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

const POS_MARKER_KEY = 'tobbihub_pos_since';

function toServer(item) {
  return {
    mediaType: item.mediaType,
    tmdbId: Number(item.id),
    season: item.season || 0,
    episode: item.episode || 0,
    title: item.title || '',
    poster: item.poster || '',
    positionSec: item.positionSec || 0,
    durationSec: item.durationSec || 0,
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
    positionSec: server.positionSec || 0,
    durationSec: server.durationSec || 0,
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

export function getSyncedStartSec(download) {
  try {
    const items = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    const match = items.find((i) =>
      Number(i.id) === Number(download.tmdbId) &&
      i.mediaType === (download.type === 'tv' ? 'tv' : 'movie') &&
      (i.mediaType !== 'tv' || (i.season === (download.season || 0) && i.episode === (download.episode || 0)))
    );
    return match?.positionSec;
  } catch {
    return undefined;
  }
}
export async function pushNativePositions() {
  try {
    if (!window?.Capacitor?.isNativePlatform?.()) return;
    const marker = Number(localStorage.getItem(POS_MARKER_KEY) || 0) || Date.now();
    if (!localStorage.getItem(POS_MARKER_KEY)) localStorage.setItem(POS_MARKER_KEY, String(marker));
    const downloads = getDownloads();
    const done = downloads.filter((d) => d.status === 'done' && d.tmdbId);
    if (!done.length) return;
    const paths = done.map((d) => d.path).filter(Boolean);
    const res = await getResumePositions({ paths });
    const items = res?.items || res?.data?.items || [];
    const newer = items.filter((r) => (r.updatedAt || 0) > marker).sort((a,b)=> (a.updatedAt||0)-(b.updatedAt||0));
    const batch = newer.slice(0,100).map((r) => {
      const d = done.find((x) => x.path === r.path) || {};
      return {
        mediaType: d.type === 'tv' ? 'tv' : 'movie',
        tmdbId: Number(d.tmdbId),
        season: d.season || 0,
        episode: d.episode || 0,
        title: d.title || '',
        poster: d.poster || '',
        positionSec: r.positionSec || 0,
        durationSec: r.durationSec || 0,
        watchedAt: r.updatedAt || Date.now(),
      };
    });
    if (!batch.length) return;
    await request('/merge', { method: 'POST', body: JSON.stringify({ items: batch }) });
    const maxUpdated = Math.max(...batch.map((b)=>b.watchedAt));
    localStorage.setItem(POS_MARKER_KEY, String(maxUpdated));
  } catch {}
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

    if (!localStorage.getItem(POS_MARKER_KEY)) localStorage.setItem(POS_MARKER_KEY, String(Date.now()));
if (owner && owner !== userIdStr) {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.setItem(OWNER_KEY, userIdStr);
      localStorage.setItem(POS_MARKER_KEY, String(Date.now()));
      const serverItems = await fetchServerItems();
      const merged = collapseServerItems(serverItems);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      return merged;
    } else if (!owner) {
      localStorage.setItem(POS_MARKER_KEY, String(Date.now()));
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
  try { localStorage.removeItem(STORAGE_KEY); } catch {}
  try { localStorage.removeItem(OWNER_KEY); } catch {}
  try { localStorage.removeItem(POS_MARKER_KEY); } catch {}
}
