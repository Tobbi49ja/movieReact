import { cachedAxiosGet } from "./cachedAxios";

const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL ||
  (import.meta.env.DEV
    ? "http://localhost:3001"
    : "https://moviereact-zzye.onrender.com");

const STORAGE_KEY = "tb_app_config";
let cached = null;

function loadStored() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function store(cfg) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {}
}

cached = loadStored();

export async function fetchAppConfig() {
  try {
    const res = await cachedAxiosGet(`${BACKEND_URL}/api/app-config`);
    const cfg = res.data?.data || null;
    if (cfg) {
      cached = cfg;
      store(cfg);
    }
    return cfg;
  } catch {
    return cached;
  }
}

export function getAppConfigSync() {
  return cached;
}