const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL ||
  (import.meta.env.DEV
    ? "http://localhost:3001"
    : "https://moviereact-zzye.onrender.com");

export function getDeviceId() {
  try {
    const storedDeviceId = localStorage.getItem("tb_device_id");
    if (storedDeviceId) return storedDeviceId;

    const deviceId = crypto.randomUUID();
    try {
      localStorage.setItem("tb_device_id", deviceId);
    } catch {}
    return deviceId;
  } catch {
    try {
      return crypto.randomUUID();
    } catch {
      return "";
    }
  }
}

export function track(type) {
  try {
    const deviceId = getDeviceId();
    void fetch(`${BACKEND_URL}/api/stats/track`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, deviceId }),
    }).catch(() => {});
  } catch {}
}
