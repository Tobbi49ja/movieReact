import { useCallback, useEffect, useRef, useState } from "react";
import { App } from "@capacitor/app";
import { cachedGet } from "../lib/apiCache";
import { useAuth } from "../context/AuthContext";
import { listMine, markSeen } from "../lib/complaints";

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
let complaintReplies = [];
let complaintAccount = null;
let complaintRequestGeneration = 0;
let complaintFetchPromise = null;

function notifyComplaintListeners() {
  for (const cb of listeners) {
    try {
      cb();
    } catch {
      // ignore
    }
  }
}

function setComplaintAccount(accountId) {
  const nextAccount = accountId || null;
  if (complaintAccount === nextAccount) return;
  complaintAccount = nextAccount;
  complaintRequestGeneration += 1;
  complaintFetchPromise = null;
  complaintReplies = [];
  notifyComplaintListeners();
}

async function fetchComplaintReplies(accountId) {
  if (!accountId) {
    setComplaintAccount(null);
    return [];
  }
  if (complaintAccount !== accountId) setComplaintAccount(accountId);
  if (complaintFetchPromise) return complaintFetchPromise;

  const generation = complaintRequestGeneration;
  const activeAccount = complaintAccount;
  const thisPromise = (async () => {
    try {
      const response = await listMine();
      if (
        complaintAccount === activeAccount &&
        complaintRequestGeneration === generation
      ) {
        complaintReplies = response.success
          ? (Array.isArray(response.data) ? response.data : []).filter((item) => item.reply)
          : complaintReplies;
        notifyComplaintListeners();
      }
    } catch {
      // keep current replies
    }
    return complaintReplies;
  })();
  complaintFetchPromise = thisPromise;
  try {
    return await thisPromise;
  } finally {
    if (complaintFetchPromise === thisPromise) complaintFetchPromise = null;
  }
}

export async function markComplaintReplySeen(id) {
  try {
    const response = await markSeen(id);
    if (!response.success) return response;
    complaintReplies = complaintReplies.map((item) =>
      item._id === id ? { ...item, userSeenReply: true } : item
    );
    notifyComplaintListeners();
    return response;
  } catch {
    return { success: false, error: "Server error" };
  }
}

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
  const { user } = useAuth();
  const accountId = user?._id || user?.id || null;
  const [items, setItems] = useState(() =>
    cachedItems.length ? withUnread(cachedItems) : []
  );
  const [replies, setReplies] = useState(() => complaintReplies);
  const [loading, setLoading] = useState(() => !cachedItems.length);
  const [error, setError] = useState(null);
  const fetchingRef = useRef(false);

  useEffect(() => {
    setComplaintAccount(accountId);
  }, [accountId]);

  useEffect(() => {
    const cb = () => setReplies([...complaintReplies]);
    listeners.add(cb);
    cb();
    return () => listeners.delete(cb);
  }, []);

  useEffect(() => {
    if (accountId) void fetchComplaintReplies(accountId);
  }, [accountId]);

  useEffect(() => {
    let mounted = true;
    let handle;
    (async () => {
      try {
        handle = await App.addListener("appStateChange", ({ isActive }) => {
          if (isActive && mounted && accountId) void fetchComplaintReplies(accountId);
        });
      } catch {
        // ignore native app-state listener failures
      }
    })();
    return () => {
      mounted = false;
      if (handle) handle.remove();
    };
  }, [accountId]);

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
    const onFocus = () => {
      fetchItems();
      if (accountId) void fetchComplaintReplies(accountId);
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [fetchItems, accountId]);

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

  const refreshReplies = useCallback(
    () => (accountId ? fetchComplaintReplies(accountId) : Promise.resolve([])),
    [accountId]
  );
  const markComplaintSeen = useCallback(
    (id) => markComplaintReplySeen(id),
    []
  );
  const unreadReplyCount = replies.filter((item) => !item.userSeenReply).length;

  return {
    items,
    loading,
    error,
    markAllSeen,
    fetchItems,
    replies,
    unreadReplyCount,
    refreshReplies,
    markComplaintSeen,
  };
}
