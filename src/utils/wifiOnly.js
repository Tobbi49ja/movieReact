import { useState, useEffect } from "react";

const STORAGE_KEY = "tb_wifionly";
const DEFAULT_OFF = false;

const subscribers = new Set();

function notify(value) {
  for (const cb of subscribers) {
    try {
      cb(value);
    } catch {
      // ignore
    }
  }
}

function getStoredValue() {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === "1") return true;
    if (raw === "0") return false;
  } catch {
    // ignore
  }
  return undefined;
}

export function isWifiOnly() {
  const stored = getStoredValue();
  if (stored !== undefined) return stored;
  return DEFAULT_OFF;
}

export async function setWifiOnly(bool) {
  const value = !!bool;
  try {
    localStorage.setItem(STORAGE_KEY, value ? "1" : "0");
  } catch {
    // ignore
  }
  notify(value);
  try {
    const { syncWifiOnly } = await import('../lib/downloader');
    syncWifiOnly();
  } catch {
    // ignore
  }
  return value;
}

export function subscribeWifiOnly(cb) {
  subscribers.add(cb);
  return () => subscribers.delete(cb);
}

export function useWifiOnly() {
  const [enabled, setEnabled] = useState(() => isWifiOnly());

  useEffect(() => {
    const onSync = (v) => setEnabled(!!v);
    const unsub = subscribeWifiOnly(onSync);

    const onStorage = (e) => {
      if (e.key === STORAGE_KEY && e.newValue !== null) {
        setEnabled(e.newValue === "1");
      }
    };
    if (typeof window !== "undefined") {
      window.addEventListener("storage", onStorage);
    }

    return () => {
      unsub();
      if (typeof window !== "undefined") {
        window.removeEventListener("storage", onStorage);
      }
    };
  }, []);

  return {
    enabled,
    setEnabled: (v) => setWifiOnly(v),
    toggle: () => setWifiOnly(!enabled),
  };
}

export default {
  isWifiOnly,
  setWifiOnly,
  useWifiOnly,
  subscribeWifiOnly,
};
