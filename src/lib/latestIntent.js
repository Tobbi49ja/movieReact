const FILLER = new Set(["latest","new","newest","recent","recently",
  "release","releases","movie","movies","film","films","show","shows",
  "nollywood","nigerian","hollywood","tv","series"]);

export function parseIntent(raw) {
  const q = String(raw || "").trim().toLowerCase();
  const yearMatch = q.match(/\b(20\d{2})\b/);
  const words = q.replace(/\b20\d{2}\b/g, " ").split(/\s+/).filter(Boolean);
  const rest = words.filter((w) => !FILLER.has(w)).join(" ");
  const isLatest = words.length > 0 && rest === "";
  return { isLatest, rest, year: yearMatch ? yearMatch[1] : null };
}

export const todayISO = () => new Date().toISOString().slice(0, 10);