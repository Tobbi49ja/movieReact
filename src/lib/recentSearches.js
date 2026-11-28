const MAX = 8;

export function getRecent(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => typeof item === "string").slice(0, MAX);
  } catch {
    return [];
  }
}

export function addRecent(key, q) {
  try {
    const value = String(q ?? "").trim();
    const previous = getRecent(key);
    if (value.length < 2) return previous;
    const next = [
      value,
      ...previous.filter((item) => item.toLowerCase() !== value.toLowerCase()),
    ].slice(0, MAX);
    localStorage.setItem(key, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

export function clearRecent(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}
