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

export function adminList({ status, page } = {}) {
  const params = new URLSearchParams();
  if (status && status !== "all") params.set("status", status);
  if (page) params.set("page", String(page));
  const query = params.toString();
  return request(`/api/complaints${query ? `?${query}` : ""}`, { method: "GET" });
}

export function adminUpdate(id, payload) {
  return request(`/api/complaints/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function adminRemove(id) {
  return request(`/api/complaints/${encodeURIComponent(id)}`, { method: "DELETE" });
}
