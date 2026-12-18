import { FiDownload, FiInbox, FiPause, FiPlay, FiTrash2, FiChevronDown } from "react-icons/fi";
import { useState, useMemo } from "react";
import SEOHelmet from "../components/seo/SEOHelmet";
import useDownloads from "../hooks/useDownloads";
import { pause, resume, play, exportFile, onExportProgress } from "../lib/downloader";
import { deleteDownloadWithFile } from "../lib/downloads";
import { resolveForProvider } from "../lib/resolver";
import "../styles/downloads.css";

function formatStatus(status) {
  return String(status || "queued").replace(/(^\w)|\s+(\w)/g, (m) => m.toUpperCase());
}

function formatSpeed(bps) {
  if (!bps || bps <= 0) return "";
  return `${(bps / (1024 * 1024)).toFixed(1)} MB/s`;
}

function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "—";
  const gb = n / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = n / (1024 * 1024);
  return `${mb >= 100 ? Math.round(mb) : mb.toFixed(1)} MB`;
}

function firstPositive(...values) {
  for (const value of values) {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 0;
}

function resolveSizeBytes(download) {
  if (download.status === "done") {
    return firstPositive(download.size, download.totalBytes, download.bytesDone);
  }
  return firstPositive(
    download.totalBytes,
    download.estBytes,
    download.quality?.estBytes,
    download.selectedQuality?.estBytes,
    download.size,
    download.bytesDone
  );
}

const FRIENDLY = {
  ENCRYPTED: "This stream is encrypted and cannot be downloaded.",
  LIVE: "Live streams can't be downloaded.",
  UNSUPPORTED: "This format is not supported for download.",
  NO_SPACE: "Not enough storage space.",
  NETWORK: "Connection was too slow or dropped. Tap Retry to continue.",
  INCOMPLETE: "Some parts did not download. Tap Retry to continue.",
  MUX_FAILED: "Failed to process the downloaded file.",
  FINALIZE_UNSUPPORTED: "Unable to finalize this download format.",
  EXPIRED: "Download link expired.",
};

function friendlyError(code, fallback) {
  return FRIENDLY[code] || fallback || "Download failed.";
}

function getShowKey(download) {
  return download.tmdbId ? `tmdb:${download.tmdbId}` : `title:${download.title || "Unknown"}`;
}

function getShowTitle(download) {
  return download.title || "Unknown Show";
}

function getSeasonNumber(download) {
  const s = Number(download.season);
  return Number.isFinite(s) && s > 0 ? s : null;
}

function getEpisodeNumber(download) {
  const e = Number(download.episode);
  return Number.isFinite(e) && e > 0 ? e : null;
}

export default function DownloadsPage() {
  const downloads = useDownloads();
  const [toast, setToast] = useState("");
  const [exportBusy, setExportBusy] = useState({});
  const [collapsed, setCollapsed] = useState({});

  const handlePlay = async (download) => {
    try {
      console.log("PLAY tap", download.id, download.status, JSON.stringify(download.path));
      setToast("Opening: " + (download.path ? download.path.split("/").slice(-2).join("/") : "NO PATH"));
      setTimeout(() => setToast(""), 2500);
      await play(download.path);
    } catch (e) {
      console.log("PLAY error", JSON.stringify(e), e && e.message);
      setToast("Play failed: " + ((e && (e.code || e.message)) || "unknown"));
      setTimeout(() => setToast(""), 4000);
    }
  };

  const handleExport = async (download) => {
    if (exportBusy[download.id] !== undefined) return;
    setExportBusy((prev) => ({ ...prev, [download.id]: 0 }));
    let listenerHandle = null;
    try {
      listenerHandle = await onExportProgress((d) => {
        if (d?.path === download.path) {
          setExportBusy((prev) => ({ ...prev, [download.id]: d.percent ?? d.progress ?? 0 }));
        }
      });
      await exportFile(download.path, download.title);
      alert("Saved to Movies/Tobbihub");
    } catch (e) {
      const code = e?.code || e?.message;
      if (code === "EXPORT_UNSUPPORTED") alert("Export needs Android 10 or newer.");
      else if (code === "NO_SPACE") alert("Not enough free space to export.");
      else alert("Export failed.");
    } finally {
      if (listenerHandle) {
        try { await listenerHandle.remove(); } catch {}
      }
      setExportBusy((prev) => {
        const next = { ...prev };
        delete next[download.id];
        return next;
      });
    }
  };

  const handleTogglePause = async (download) => {
    const canPause = ["queued", "downloading"].includes(download.status);
    if (canPause) pause(download.id);
    else {
      try {
        await resume(download.id);
      } catch (e) {
        throw e;
      }
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Delete this download and its files?")) return;
    await deleteDownloadWithFile(id);
  };

  const handleRetryExpired = async (download) => {
    try {
      const result = await resolveForProvider(download.providerId || download.provider, {
        tmdbId: download.tmdbId,
        type: download.type || "movie",
        season: download.season,
        episode: download.episode,
      });
      const qualities = Array.isArray(result?.qualities) ? result.qualities : [];
      const quality = qualities.find((q) => (q.label || q.quality) === download.quality) || qualities[0];
      if (!quality) throw new Error("No matching quality found.");
      await resume(download.id, { quality, headers: result?.headers || {} });
    } catch (e) {
      alert(e?.message || "Retry failed.");
    }
  };

  const toggleCollapse = (key) => {
    setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const grouped = useMemo(() => {
    const movies = [];
    const tvByShow = new Map();
    const other = [];

    for (const d of downloads) {
      const season = getSeasonNumber(d);
      const episode = getEpisodeNumber(d);
      const hasSeasonEpisode = season !== null && episode !== null;

      if (!hasSeasonEpisode) {
        if (d.type === "movie" || (!d.type && !season && !episode)) {
          movies.push(d);
        } else {
          other.push(d);
        }
      } else {
        const showKey = getShowKey(d);
        if (!tvByShow.has(showKey)) {
          tvByShow.set(showKey, { title: getShowTitle(d), seasons: new Map() });
        }
        const show = tvByShow.get(showKey);
        if (!show.seasons.has(season)) {
          show.seasons.set(season, []);
        }
        show.seasons.get(season).push(d);
      }
    }

    for (const show of tvByShow.values()) {
      for (const eps of show.seasons.values()) {
        eps.sort((a, b) => getEpisodeNumber(a) - getEpisodeNumber(b));
      }
    }

    const sortedShows = Array.from(tvByShow.entries()).sort((a, b) =>
      a[1].title.localeCompare(b[1].title)
    ).map(([key, show]) => ({
      key,
      title: show.title,
      seasons: Array.from(show.seasons.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([seasonNum, episodes]) => ({ seasonNum, episodes }))
    }));

    movies.sort((a, b) => (a.title || "").localeCompare(b.title || ""));
    other.sort((a, b) => (a.title || "").localeCompare(b.title || ""));

    return { movies, shows: sortedShows, other };
  }, [downloads]);

  const renderCard = (download) => {
    const progress = Math.min(Math.max(Number(download.progress) || 0, 0), 100);
    const canPause = ["queued", "downloading"].includes(download.status);
    const isDownloading = download.status === "downloading";
    const isPaused = download.status === "paused";
    const isActive = isDownloading || isPaused;
    const speed = formatSpeed(download.speedBps);
    const seasonNum = getSeasonNumber(download);
    const episodeNum = getEpisodeNumber(download);
    const showEpisodeBadge = seasonNum !== null && episodeNum !== null;
    const isPausable = ["queued", "downloading", "paused", "failed"].includes(download.status);
    const showSpeed = download.status === "downloading";

    return (
      <article key={download.id} className={`downloads-card ${download.status}`}>
        <div className="downloads-card-poster" onClick={() => download.status === "done" && handlePlay(download)} style={{ cursor: download.status === "done" ? "pointer" : undefined }}>
          {download.poster ? (
            <img src={download.poster} alt={download.title || "Download poster"} />
          ) : (
            <div className="downloads-poster-fallback">
              <span>{download.title?.slice(0, 2).toUpperCase() || "DL"}</span>
            </div>
          )}
          <div className="downloads-card-overlay">
            <div className="downloads-overlay-row">
              {showEpisodeBadge && (
                <div className="downloads-card-episode-badge">
                  <span className="badge-part badge-season">S{seasonNum}</span>
                  <span className="badge-sep"> · </span>
                  <span className="badge-part badge-episode">E{episodeNum}</span>
                </div>
              )}
              {isPausable && (
                <button
                  type="button"
                  className="downloads-overlay-btn downloads-overlay-btn--pause-resume"
                  onClick={(e) => { e.stopPropagation(); handleTogglePause(download); }}
                  aria-label={canPause ? "Pause download" : "Resume download"}
                >
                  {canPause ? <FiPause aria-hidden="true" /> : <FiPlay aria-hidden="true" />}
                </button>
              )}
              {download.status === "done" && (
                <button
                  type="button"
                  className="downloads-overlay-btn downloads-overlay-btn--export"
                  onClick={(e) => { e.stopPropagation(); handleExport(download); }}
                  aria-label="Export download"
                >
                  {exportBusy[download.id] !== undefined ? `${exportBusy[download.id]}%` : <FiDownload aria-hidden="true" />}
                </button>
              )}
            </div>
            {download.status === "done" && (
              <button type="button" className="downloads-overlay-btn play" onClick={(e) => { e.stopPropagation(); handlePlay(download); }} aria-label="Play download">
                <FiPlay aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className="downloads-overlay-btn delete"
              onClick={(e) => { e.stopPropagation(); handleDelete(download.id); }}
              aria-label="Delete download"
            >
              <FiTrash2 aria-hidden="true" />
            </button>
          </div>
          {isActive && (
            <div className="downloads-card-progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
              <div className="downloads-card-progress-fill" style={{ width: `${progress}%` }} />
            </div>
          )}
        </div>

        <div className="downloads-card-info">
          <h3 className="downloads-card-title">{download.title || "Untitled download"}</h3>
          <div className="downloads-card-meta">
            <span className="downloads-card-quality">
              {download.quality || "1080p"}
              {download.status === "failed" ? " • Failed" : ` • ${formatBytes(resolveSizeBytes(download))}`}
            </span>
            <span className={`downloads-card-status ${download.status}`}>
              {formatStatus(download.status)}
            </span>
          </div>
          {showSpeed && (
            <div className="downloads-card-speed">
              <span>{speed}</span>
              <span>{progress}%</span>
            </div>
          )}
          {download.status === "failed" && (
            <div className="downloads-card-error">
              {friendlyError(download.errorCode, download.error || download.message)}
              {download.errorCode && !["ENCRYPTED","LIVE","UNSUPPORTED","AUDIO_ENCRYPTED","AUDIO_LIVE","AUDIO_UNSUPPORTED","MUX_FAILED"].includes(download.errorCode) && (
                <button
                  type="button"
                  className="downloads-retry-btn"
                  onClick={async () => {
                    try {
                      await handleRetryExpired(download);
                      return;
                    } catch {
                      // fall through to plain resume below
                    }
                    try {
                      await resume(download.id);
                    } catch (e) {
                      setToast((e && (e.message || e.code)) || "Retry failed.");
                      setTimeout(() => setToast(""), 4000);
                    }
                  }}
                >
                  Retry
                </button>
              )}
            </div>
          )}
        </div>
      </article>
    );
  };

  return (
    <main id="main-content" className="downloads-page">
      <SEOHelmet title="Downloads - Tobbihub" description="Manage your queued and completed downloads on Tobbihub." />
      <div className="downloads-shell">
        <header className="downloads-header">
          <div className="downloads-heading-group">
            <p className="downloads-kicker">Library</p>
            <h1 className="downloads-title">Downloads</h1>
          </div>
          <div className="downloads-count">
            <FiDownload aria-hidden="true" />
            <span>{downloads.length} item{downloads.length === 1 ? "" : "s"}</span>
          </div>
        </header>

        {downloads.length === 0 ? (
          <div className="downloads-empty">
            <div className="downloads-empty-icon"><FiInbox aria-hidden="true" /></div>
            <h2>No downloads yet</h2>
            <p>Start a download from a movie or show, and it will show up here with progress and status.</p>
          </div>
        ) : (
          <div className="downloads-list">
            {grouped.movies.length > 0 && (
              <section className="downloads-section">
                <h2 className="downloads-section-title">Movies</h2>
                <div className="downloads-grid">
                  {grouped.movies.map(renderCard)}
                </div>
              </section>
            )}

            {grouped.shows.length > 0 && (
              <section className="downloads-section">
                <h2 className="downloads-section-title">TV Shows</h2>
                {grouped.shows.map((show) =>
                  show.seasons.map((season) => {
                    const collapseKey = `${show.key}:${season.seasonNum}`;
                    const isCollapsed = collapsed[collapseKey] === true;
                    return (
                      <div key={collapseKey} className="downloads-season-group">
                        <button
                          type="button"
                          className="downloads-season-header"
                          onClick={() => toggleCollapse(collapseKey)}
                          aria-expanded={!isCollapsed}
                        >
                          <span className="downloads-season-title">
                            {show.title} · Season {season.seasonNum}
                          </span>
                          <span className="downloads-season-count">{season.episodes.length} episode{season.episodes.length === 1 ? "" : "s"}</span>
                          <FiChevronDown className={`downloads-season-chevron ${isCollapsed ? "collapsed" : ""}`} aria-hidden="true" />
                        </button>
                        {!isCollapsed && (
                          <div className="downloads-grid downloads-season-grid">
                            {season.episodes.map((ep) => (
                              <article key={ep.id} className={`downloads-card ${ep.status}`}>
                                <div className="downloads-card-poster" onClick={() => ep.status === "done" && handlePlay(ep)} style={{ cursor: ep.status === "done" ? "pointer" : undefined }}>
                                  {ep.poster ? (
                                    <img src={ep.poster} alt={ep.title || "Download poster"} />
                                  ) : (
                                    <div className="downloads-poster-fallback">
                                      <span>{ep.title?.slice(0, 2).toUpperCase() || "DL"}</span>
                                    </div>
                                  )}
                                  <div className="downloads-card-overlay">
                                    <div className="downloads-overlay-row">
                                      <div className="downloads-card-episode-badge">
                                        <span className="badge-part badge-season">S{season.seasonNum}</span>
                                        <span className="badge-sep"> · </span>
                                        <span className="badge-part badge-episode">E{getEpisodeNumber(ep)}</span>
                                      </div>
                                      {["queued", "downloading", "paused", "failed"].includes(ep.status) && (
                                        <button
                                          type="button"
                                          className="downloads-overlay-btn downloads-overlay-btn--pause-resume"
                                          onClick={(e) => { e.stopPropagation(); handleTogglePause(ep); }}
                                          aria-label={["queued", "downloading"].includes(ep.status) ? "Pause download" : "Resume download"}
                                        >
                                          {["queued", "downloading"].includes(ep.status) ? <FiPause aria-hidden="true" /> : <FiPlay aria-hidden="true" />}
                                        </button>
                                      )}
                                      {ep.status === "done" && (
                                        <button
                                          type="button"
                                          className="downloads-overlay-btn downloads-overlay-btn--export"
                                          onClick={(e) => { e.stopPropagation(); handleExport(ep); }}
                                          aria-label="Export download"
                                        >
                                          {exportBusy[ep.id] !== undefined ? `${exportBusy[ep.id]}%` : <FiDownload aria-hidden="true" />}
                                        </button>
                                      )}
                                    </div>
                                    {ep.status === "done" && (
                                      <button type="button" className="downloads-overlay-btn play" onClick={(e) => { e.stopPropagation(); handlePlay(ep); }} aria-label="Play download">
                                        <FiPlay aria-hidden="true" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="downloads-overlay-btn delete"
                                      onClick={(e) => { e.stopPropagation(); handleDelete(ep.id); }}
                                      aria-label="Delete download"
                                    >
                                      <FiTrash2 aria-hidden="true" />
                                    </button>
                                  </div>
                                  {["queued", "downloading", "paused"].includes(ep.status) && (
                                    <div className="downloads-card-progress" role="progressbar" aria-valuenow={Math.min(Math.max(Number(ep.progress) || 0, 0), 100)} aria-valuemin={0} aria-valuemax={100}>
                                      <div className="downloads-card-progress-fill" style={{ width: `${Math.min(Math.max(Number(ep.progress) || 0, 0), 100)}%` }} />
                                    </div>
                                  )}
                                </div>

                                <div className="downloads-card-info">
                                  <h3 className="downloads-card-title">{ep.title || "Untitled download"}</h3>
                                  <div className="downloads-card-meta">
                                    <span className="downloads-card-quality">
                                      {ep.quality || "1080p"}
                                      {ep.status === "failed" ? " • Failed" : ` • ${formatBytes(resolveSizeBytes(ep))}`}
                                    </span>
                                    <span className={`downloads-card-status ${ep.status}`}>
                                      {formatStatus(ep.status)}
                                    </span>
                                  </div>
                                  {ep.status === "downloading" && (
                                    <div className="downloads-card-speed">
                                      {formatSpeed(ep.speedBps) && <span>{formatSpeed(ep.speedBps)}</span>}
                                      <span>{Math.min(Math.max(Number(ep.progress) || 0, 0), 100)}%</span>
                                    </div>
                                  )}
                                  {ep.status === "failed" && (
                                    <div className="downloads-card-error">
                                      {friendlyError(ep.errorCode, ep.error || ep.message)}
                                      {ep.errorCode && !["ENCRYPTED","LIVE","UNSUPPORTED","AUDIO_ENCRYPTED","AUDIO_LIVE","AUDIO_UNSUPPORTED","MUX_FAILED"].includes(ep.errorCode) && (
                                        <button
                                          type="button"
                                          className="downloads-retry-btn"
                                          onClick={async () => {
                                            try {
                                              await handleRetryExpired(ep);
                                              return;
                                            } catch {
                                              // fall through to plain resume below
                                            }
                                            try {
                                              await resume(ep.id);
                                            } catch (e) {
                                              setToast((e && (e.message || e.code)) || "Retry failed.");
                                              setTimeout(() => setToast(""), 4000);
                                            }
                                          }}
                                        >
                                          Retry
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </article>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </section>
            )}

            {grouped.other.length > 0 && (
              <section className="downloads-section">
                <h2 className="downloads-section-title">Other</h2>
                <div className="downloads-grid">
                  {grouped.other.map(renderCard)}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
      {toast && <div className="downloads-toast" role="status">{toast}</div>}
    </main>
  );
}