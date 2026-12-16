import { useCallback, useEffect, useRef, useState } from "react";
import { cachedGet } from "../lib/apiCache";

const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL ||
  (import.meta.env.DEV
    ? "http://localhost:3001"
    : "https://moviereact-zzye.onrender.com");

const SEEN_KEY = "tb_notif_seen";
const CACHE_KEY = "tb_notif_cache_v12";
const NOTIF_TTL_MS = 24 * 60 * 60 * 1000;
const FETCH_THROTTLE_MS = 60 * 1000;

try { localStorage.removeItem("tb_notif_cache"); } catch {}

function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

let cachedItems = readCache();
let seen = readSeen();
let lastFetchAt = 0;
const listeners = new Set();

function writeCache(value) {
  cachedItems = value;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(value));
  } catch {
    // ignore
  }
}

function readSeen() {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return raw && !Number.isNaN(Date.parse(raw)) ? raw : null;
  } catch {
    return null;
  }
}

function writeSeen(value) {
  seen = value;
  try {
    if (value) localStorage.setItem(SEEN_KEY, value);
    else localStorage.removeItem(SEEN_KEY);
  } catch {
    // ignore
  }
}

function notify() {
  for (const cb of listeners) {
    try {
      cb();
    } catch {
      // ignore
    }
  }
}

function withUnread(items) {
  const seenTime = seen ? Date.parse(seen) : 0;
  return items.map((item) => ({
    ...item,
    unread: !seenTime || Date.parse(item.createdAt) > seenTime,
  }));
}

export default function useNotifications() {
  const [items, setItems] = useState(() =>
    cachedItems.length ? withUnread(cachedItems) : []
  );
  const [loading, setLoading] = useState(() => !cachedItems.length);
  const [error, setError] = useState(null);
  const fetchingRef = useRef(false);

  const fetchItems = useCallback(async ({ force = false } = {}) => {
    const now = Date.now();
    if (fetchingRef.current || (!force && now - lastFetchAt < FETCH_THROTTLE_MS)) {
      if (cachedItems.length) {
        setItems(withUnread(cachedItems));
        setLoading(false);
      }
      return;
    }
    fetchingRef.current = true;
    setLoading(true);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    try {
      const list = await cachedGet(
        `${BACKEND_URL}/api/notifications?limit=30`,
        () =>
          fetch(`${BACKEND_URL}/api/notifications?limit=30`, { signal: ctrl.signal }).then(
            (res) => {
              if (!res.ok) throw new Error(`HTTP ${res.status}`);
              return res.json();
            }
          ),
        { ttlMs: NOTIF_TTL_MS }
      );
      const itemsList = Array.isArray(list?.items) ? list.items : Array.isArray(list) ? list : [];
      writeCache(itemsList);
      setItems(withUnread(itemsList));
      setError(null);
      lastFetchAt = Date.now();
    } catch (err) {
      if (cachedItems.length) setItems(withUnread(cachedItems));
      setError(err.message || "Failed to load notifications");
    } finally {
      clearTimeout(timer);
      fetchingRef.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const onFocus = () => fetchItems();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [fetchItems]);

  useEffect(() => {
    const cb = () => {
      setItems((prev) => withUnread(prev));
    };
    listeners.add(cb);
    return () => listeners.delete(cb);
  }, []);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const markAllSeen = useCallback(() => {
    setItems((prev) => {
      if (!prev.length) return prev;
      const newest = prev.reduce(
        (max, item) => Math.max(max, Date.parse(item.createdAt) || 0),
        0
      );
      if (newest > 0) writeSeen(new Date(newest).toISOString());
      notify();
      return withUnread(prev);
    });
  }, []);

  return { items, loading, error, markAllSeen, fetchItems };
}
