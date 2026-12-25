const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL ||
  (import.meta.env.DEV
    ? "http://localhost:3001"
    : "https://moviereact-zzye.onrender.com");

async function request(path, options = {}) {
  const token = localStorage.getItem("tobbihub_token");
  try {
    const response = await fetch(`${BACKEND_URL}${path}`, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        Authorization: `Bearer ${token}`,
        ...options.headers,
      },
    });
    return await response.json();
  } catch {
    return { success: false, error: "Server error" };
  }
}

export function create(subject, message) {
  return request("/api/complaints", {
    method: "POST",
    body: JSON.stringify({ subject, message }),
  });
}

export function listMine() {
  return request("/api/complaints/mine", { method: "GET" });
}

export function markSeen(id) {
  return request(`/api/complaints/${encodeURIComponent(id)}/seen`, { method: "PATCH" });
}
