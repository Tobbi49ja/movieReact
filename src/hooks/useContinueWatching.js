import {
  syncOnAuth,
  clearOnLogout,
  putServerItem,
  deleteServerItem,
  deleteAllServerItems,
} from '../lib/progressSync';

const STORAGE_KEY = 'tobbihub_continue_watching';
const MAX_ITEMS = 100;
const TOKEN_KEY = 'tobbihub_token';

function isLoggedIn() {
  try {
    return !!localStorage.getItem(TOKEN_KEY);
  } catch {
    return false;
  }
}

export function useContinueWatching() {
  const getAll = () => {
    try {
      const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch { return []; }
  };

  const persist = (list) => {
    const deduped = new Map();
    list.forEach((item) => {
      const key = `${item.mediaType}:${item.id}`;
      const prev = deduped.get(key);
      if (!prev || (item.timestamp || 0) >= (prev.timestamp || 0)) {
        deduped.set(key, item);
      }
    });
    const sorted = Array.from(deduped.values()).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sorted.slice(0, MAX_ITEMS)));
  };

  const saveProgress = (item) => {
    // item: { id, title, poster, mediaType, season, episode, progress, timestamp }
    const nowItem = { ...item, timestamp: item.timestamp || Date.now() };
    const list = getAll().filter(i => !(i.id === item.id && i.mediaType === item.mediaType));
    list.unshift(nowItem);
    persist(list);

    if (isLoggedIn()) {
      putServerItem(nowItem).catch(() => {
        const current = getAll();
        const idx = current.findIndex(i => i.id === item.id && i.mediaType === item.mediaType);
        if (idx >= 0) {
          current[idx] = { ...current[idx], dirty: true };
          persist(current);
        }
      });
    }
  };

  const remove = (id, mediaType) => {
    const list = getAll().filter(i => !(i.id === id && i.mediaType === mediaType));
    persist(list);
    if (isLoggedIn()) {
      void deleteServerItem(id, mediaType).catch(() => {});
    }
  };

  const clearAll = () => {
    localStorage.removeItem(STORAGE_KEY);
    if (isLoggedIn()) {
      void deleteAllServerItems().catch(() => {});
    }
  };

  const getProgress = (id, mediaType) => {
    return getAll().find(i => i.id === id && i.mediaType === mediaType) || null;
  };

  return { getAll, saveProgress, remove, clearAll, getProgress };
}

export { syncOnAuth, clearOnLogout };
