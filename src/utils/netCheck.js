const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL ||
  (import.meta.env.DEV
    ? "http://localhost:3001"
    : "https://moviereact-zzye.onrender.com");

const API_BASE = `${BACKEND_URL}/api`;

const TIMEOUT_MS = 3000;
const INTERNET_TIMEOUT_MS = 3000;
const SLOW_RTT_MS = 2500;

const GSTATIC_URL = "https://www.gstatic.com/generate_204";

export async function checkConnection() {
  const apiCtrl = new AbortController();
  const apiTimer = setTimeout(() => apiCtrl.abort(), TIMEOUT_MS);

  const internetCtrl = new AbortController();
  const internetTimer = setTimeout(() => internetCtrl.abort(), INTERNET_TIMEOUT_MS);

  const started = performance.now();

  const apiPromise = fetch(`${API_BASE}/ping?t=${Date.now()}`, {
    signal: apiCtrl.signal,
    cache: "no-store",
  })
    .then((res) => {
      const rtt = performance.now() - started;
      return { ok: true, slow: rtt > SLOW_RTT_MS, rtt };
    })
    .catch((err) => {
      const rtt = performance.now() - started;
      return {
        ok: false,
        reason: err?.name === "AbortError" ? "timeout" : "network",
        rtt,
      };
    })
    .finally(() => clearTimeout(apiTimer));

  const internetPromise = fetch(GSTATIC_URL, {
    mode: "no-cors",
    cache: "no-store",
    signal: internetCtrl.signal,
  })
    .then(() => ({ ok: true }))
    .catch(() => ({ ok: false }))
    .finally(() => clearTimeout(internetTimer));

  const [apiRes, internetRes] = await Promise.all([apiPromise, internetPromise]);
  const rtt = performance.now() - started;

  if (apiRes.ok) {
    return { state: "online", ok: true, reason: undefined, slow: apiRes.slow || rtt > SLOW_RTT_MS, rtt };
  }

  if (internetRes.ok) {
    return { state: "server", ok: true, reason: "server", slow: false, rtt };
  }

  return { state: "offline", ok: false, reason: "offline", slow: false, rtt };
}
