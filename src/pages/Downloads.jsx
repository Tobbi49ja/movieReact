import { FiDownload, FiInbox, FiPause, FiPlay, FiTrash2 } from "react-icons/fi";
import { useState } from "react";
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

export default function DownloadsPage() {
  const downloads = useDownloads();
  const [toast, setToast] = useState("");
  const [exportBusy, setExportBusy] = useState({});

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
        if (e?.code === "WIFI_ONLY") {
          alert("Wi-Fi only is on. Connect to Wi-Fi to resume.");
          return;
        }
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
      alert(e?.code === "WIFI_ONLY" ? "Wi-Fi only is on. Connect to Wi-Fi to resume." : e?.message || "Retry failed.");
    }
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
          <div className="downloads-grid">
            {downloads.map((download) => {
              const progress = Math.min(Math.max(Number(download.progress) || 0, 0), 100);
              const canPause = ["queued", "downloading"].includes(download.status);
              const isDownloading = download.status === "downloading";
              const isPaused = download.status === "paused";
              const isActive = isDownloading || isPaused;
              const speed = formatSpeed(download.speedBps);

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
                      {isActive && (
                        <button
                          type="button"
                          className="downloads-overlay-btn"
                          onClick={(e) => { e.stopPropagation(); handleTogglePause(download); }}
                          aria-label={canPause ? "Pause download" : "Resume download"}
                        >
                          {canPause ? <FiPause aria-hidden="true" /> : <FiPlay aria-hidden="true" />}
                        </button>
                      )}
                      {download.status === "done" && (
                        <button type="button" className="downloads-overlay-btn play" onClick={(e) => { e.stopPropagation(); handlePlay(download); }} aria-label="Play download">
                          <FiPlay aria-hidden="true" />
                        </button>
                      )}
                      {download.status === "done" && (
                        <button type="button" className="downloads-overlay-btn" onClick={(e) => { e.stopPropagation(); handleExport(download); }} aria-label="Export download">
                          {exportBusy[download.id] !== undefined ? `${exportBusy[download.id]}%` : <FiDownload aria-hidden="true" />}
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
                    {isActive && (
                      <div className="downloads-card-speed">
                        {speed && <span>{speed}</span>}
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
                                if (e?.code === "WIFI_ONLY") {
                                  alert("Wi-Fi only is on. Connect to Wi-Fi to resume.");
                                  return;
                                }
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
            })}
          </div>
        )}
      </div>
      {toast && <div className="downloads-toast" role="status">{toast}</div>}
    </main>
  );
}