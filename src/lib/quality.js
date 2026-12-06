const TMDB_KEY = import.meta.env.VITE_TMDB_API_KEY;
const TMDB_BASE = "https://api.themoviedb.org/3";

const STORAGE_KEY_PREFIX = "tb_release_info_";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const DAYS_120_MS = 120 * 24 * 60 * 60 * 1000;

function storageKey(tmdbId) {
  return `${STORAGE_KEY_PREFIX}${tmdbId}`;
}

function isFresh(ts) {
  return Date.now() - ts < SEVEN_DAYS_MS;
}

export async function getReleaseInfo(tmdbId) {
  const key = storageKey(tmdbId);
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.ts && isFresh(parsed.ts)) {
        return { digitalDate: parsed.digitalDate, theatricalDate: parsed.theatricalDate };
      }
    }
  } catch {}

  try {
    const res = await fetch(`${TMDB_BASE}/movie/${tmdbId}/release_dates?api_key=${TMDB_KEY}`);
    const data = await res.json();
    const results = Array.isArray(data?.results) ? data.results : [];
    let digitalDate = null;
    let theatricalDate = null;
    for (const entry of results) {
      const dates = Array.isArray(entry?.release_dates) ? entry.release_dates : [];
      for (const d of dates) {
        const type = Number(d.type);
        const date = d.release_date;
        if (!date) continue;
        if ([4, 5, 6].includes(type)) {
          if (!digitalDate || date < digitalDate) digitalDate = date;
        }
        if ([1, 2, 3].includes(type)) {
          if (!theatricalDate || date < theatricalDate) theatricalDate = date;
        }
      }
    }
    const info = { digitalDate, theatricalDate };
    try {
      localStorage.setItem(key, JSON.stringify({ ...info, ts: Date.now() }));
    } catch {}
    return info;
  } catch {
    return { digitalDate: null, theatricalDate: null };
  }
}

export function assessQuality({ releaseDate, info, height, bandwidth }) {
  const now = Date.now();
  const releaseMs = releaseDate ? new Date(releaseDate).getTime() : null;
  const digitalMs = info && info.digitalDate ? new Date(info.digitalDate).getTime() : null;
  const theatricalMs = info && info.theatricalDate ? new Date(info.theatricalDate).getTime() : null;
  const releaseMsToUse = releaseMs || theatricalMs || null;

  let tier = "unknown";
  let title = "Quality unknown";
  let note = "";

  if (digitalMs !== null && digitalMs < now) {
    tier = "hd";
    title = "Likely HD";
  } else if (digitalMs === null && releaseMsToUse && now - releaseMsToUse < DAYS_120_MS) {
    tier = "cam";
    title = "Likely CAM";
    note = "May be a camera recording, low quality";
  } else if (releaseMsToUse && now - releaseMsToUse >= DAYS_120_MS) {
    tier = "hd";
    title = "Likely HD";
  }

  if (height >= 720 && bandwidth < 1000000) {
    note = note ? `${note} Low bitrate` : "Low bitrate";
  }

  return { tier, title, note };
}
