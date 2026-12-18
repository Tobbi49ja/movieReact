import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import { resolveForProvider, invalidateResolveCache } from "../lib/resolver";
import { start } from "../lib/downloader";
import { addDownload, getDownloads } from "../lib/downloads";
import { getProviderById, getDownloadableProviders, getDownloadProviderId, buildProviderEmbedUrl } from "../lib/providerUrls";
import { checkConnection } from "../utils/netCheck";
import { getReleaseInfo, assessQuality } from "../lib/quality";

const MSG_NO_DOWNLOAD = "Download isn't available for this title, stream only.";
const MSG_SCAN_FAILED = "Couldn't find a download right now. Try again in a moment, or stream it.";

let cancelResolveTimer = null;

function makeId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

const nowMs = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

const parseQualityRank = (quality) => {
  const bandwidth = Number(quality?.avgBandwidth ?? quality?.bandwidth);
  if (Number.isFinite(bandwidth) && bandwidth > 0) return bandwidth;
  return 0;
};

const formatSize = (estBytes) => {
  if (typeof estBytes !== "number" || !Number.isFinite(estBytes) || estBytes <= 0) {
    return "Size unknown";
  }
  const mb = estBytes / (1024 * 1024);
  if (mb < 1024) {
    return `~${Math.round(mb)} MB`;
  }
  return `~${(mb / 1024).toFixed(1)} GB`;
};

const languageName = (language) => {
  if (!language) return "";
  const code = String(language).trim();
  const normalized = code.toLowerCase().replace(/_/g, "-");
  const base = normalized.split("-")[0];
  const aliases = {
    eng: "en", fra: "fr", fre: "fr", deu: "de", ger: "de",
    spa: "es", ita: "it", por: "pt", rus: "ru", jpn: "ja",
    kor: "ko", chi: "zh", zho: "zh",
  };
  const lookupCode = aliases[base] || base;
  try {
    const name = new Intl.DisplayNames(["en"], { type: "language" }).of(lookupCode);
    if (name) return name;
  } catch {}
  return code;
};

const isEnglishLanguage = (language) =>
  String(language || "").trim().toLowerCase().replace(/_/g, "-").startsWith("en");

const toLanguageArray = (languages) => {
  if (Array.isArray(languages)) return languages;
  if (languages && typeof languages.toArray === "function") return languages.toArray();
  return [];
};

export default function DownloadSheet({
  tmdbId,
  type,
  season,
  episode,
  title,
  releaseDate,
  runtime,
  poster,
  originalLanguage,
  providerId,
  onProviderChange,
  onClose,
}) {
  const initialProviderId = getDownloadProviderId(providerId);

  const [status, setStatus] = useState("preparing");
  const [stage, setStage] = useState("checking");
  const [note, setNote] = useState("");
  const [qualities, setQualities] = useState([]);
  const [subtitles, setSubtitles] = useState([]);
  const [selectedQuality, setSelectedQuality] = useState(null);
  const [selectedSubtitle, setSelectedSubtitle] = useState("none");
  const [error, setError] = useState("");
  const [resolverHeaders, setResolverHeaders] = useState({});
  const [activeProviderId, setActiveProviderId] = useState(initialProviderId);
  const [triedProviders, setTriedProviders] = useState([]);
  const [softBudgetVisible, setSoftBudgetVisible] = useState(false);
  const [releaseInfo, setReleaseInfo] = useState(null);
  const [qualityAssessment, setQualityAssessment] = useState(null);
  const [downloadConfirmVisible, setDownloadConfirmVisible] = useState(false);
  const triedRef = useRef(new Set());
  const controllerRef = useRef(null);
  const retryCountRef = useRef(0);
  const lastResultRef = useRef(null);
  const scanIdRef = useRef(0);
  const scanCtxRef = useRef({});
  const startingRef = useRef(false);

  const normalizedType = String(type || "movie").trim() || "movie";

  const sheetOpenAtRef = useRef(nowMs());

  scanCtxRef.current = { tmdbId, type: normalizedType, season, episode, onProviderChange };

  const startScan = useCallback(async (providerIdArg, reason) => {
    const myScanId = scanIdRef.current + 1;
    scanIdRef.current = myScanId;
    const provider = providerIdArg || "";

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const ctx = scanCtxRef.current;
    const isStale = () => scanIdRef.current !== myScanId || controller.signal.aborted;
    const isSuperseded = () => scanIdRef.current !== myScanId;
    let scanSettled = false;
    let offlineReason = "";

    setStatus("preparing");
    setStage("checking");
    setSoftBudgetVisible(false);
    setNote("");
    setError("");
    setSelectedQuality(null);
    setSelectedSubtitle("none");
    setQualities([]);
    setSubtitles([]);
    setResolverHeaders({});
    lastResultRef.current = null;

    const checkStart = nowMs();
    const pingPromise = checkConnection().catch((checkError) => {
        return { ok: false, reason: "unreachable" };
    });

    // Start the scan concurrently with the ping. If a matching scan is already in
    // flight (e.g. a background prefetch), resolver.resolveForProvider joins it and we
    // never preempt it — we only abort this component's own controller.
    const resolveStart = nowMs();
    const scanPromise = resolveForProvider(
      provider,
      { tmdbId: ctx.tmdbId, type: ctx.type, season: ctx.season, episode: ctx.episode },
      { signal: controller.signal }
    );

    const pingDone = pingPromise.then((connection) => {
        if (!connection.ok) {
        offlineReason = connection.reason || "unreachable";
        return { offline: true };
      }
      if (!isStale() && !scanSettled) {
            setStage("finding");
        if (connection.slow) {
          setNote("Weak connection, scanning may take longer");
        }
      }
      return { offline: false };
    });

    pingDone.then((ping) => {
      if (ping.offline && !isSuperseded()) {
        controller.abort();
      }
    });

    try {
      const result = await scanPromise;
      if (isStale()) return;
      scanSettled = true;

  
        setStage("qualities");
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (isStale()) return;

      const nextQualities = (Array.isArray(result?.qualities) ? result.qualities : []).filter((q) => q && q.url);
      const nextSubtitles = Array.isArray(result?.subtitles) ? result.subtitles : [];
      const sortedQualities = [...nextQualities].sort((a, b) => parseQualityRank(b) - parseQualityRank(a));

      lastResultRef.current = result;
      setQualities(sortedQualities);
      setSubtitles(nextSubtitles);
      setResolverHeaders(result?.headers || {});
      if (sortedQualities.length > 0) {
        setSelectedQuality(sortedQualities[0]);
      }
      setStatus("ready");
      ctx.onProviderChange?.(provider);
    } catch (loadError) {
      scanSettled = true;
      if (loadError?.message === "Cancelled") {
        if (offlineReason && !isSuperseded()) {
          setStatus("error");
          setError(
            offlineReason === "offline"
              ? "No internet connection. Connect and try again."
              : "Can't reach the server. Check your connection."
          );
        }
        if (!isSuperseded() && retryCountRef.current < 1) {
          retryCountRef.current += 1;
          startScan(provider, "retry-cancel");
        }
        return;
      }
      if (isStale()) return;
      const isTimeout = loadError?.name === "AbortError" || /timeout/i.test(String(loadError?.message || ""));
        console.error("Failed to resolve download sources:", loadError);

      triedRef.current.add(provider);
      const tried = Array.from(triedRef.current); setTriedProviders(tried);
      const next = getDownloadableProviders().find((s) => !triedRef.current.has(s.id));
      if (next) { setActiveProviderId(next.id); startScan(next.id, "auto-fallback"); return; }
      setError(loadError?.code === "NO_STREAM" ? MSG_NO_DOWNLOAD : MSG_SCAN_FAILED); setStatus("exhausted");
    }
    // Reads everything from refs; identity is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    clearTimeout(cancelResolveTimer);
    startScan(initialProviderId, "open");
    return () => {
      cancelResolveTimer = setTimeout(() => {
      scanIdRef.current += 1;
      controllerRef.current?.abort();
      }, 400);
    };
    // Mount only: providerId is captured once at open time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let mounted = true;
    if (!tmdbId || normalizedType !== "movie") {
      setReleaseInfo(null);
      return;
    }
    getReleaseInfo(tmdbId).then((info) => {
      if (mounted) setReleaseInfo(info);
    });
    return () => {
      mounted = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tmdbId, normalizedType]);

  useEffect(() => {
    if (status !== "ready" || !selectedQuality || !releaseInfo) return;
    const resolution = String(selectedQuality.resolution || "");
    const heightMatch = resolution.match(/\d+/);
    const height = heightMatch ? Number(heightMatch[0]) : 0;
    const bandwidth = Number(selectedQuality.bandwidth ?? selectedQuality.avgBandwidth ?? 0);
    setQualityAssessment(assessQuality({ releaseDate, info: releaseInfo, height, bandwidth }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, selectedQuality, releaseInfo, releaseDate]);

  useEffect(() => {
    if (status !== "preparing" || stage !== "finding") return undefined;
    const timer = setTimeout(() => {
        setSoftBudgetVisible(true);
    }, 10000);
    return () => clearTimeout(timer);
  }, [status, stage, activeProviderId]);

  const subtitleOptions = useMemo(() => {
    const options = [{ id: "none", lang: "none", label: "None" }, ...subtitles];
    return options;
  }, [subtitles]);

  const sortedQualities = useMemo(
    () => [...qualities].sort((a, b) => parseQualityRank(b) - parseQualityRank(a)),
    [qualities]
  );

  const audioLanguageCheck = useMemo(() => {
    const selectedAudioLang = selectedQuality?.audioLang;
    const selectedAudioLangSet = selectedAudioLang != null && String(selectedAudioLang).trim() !== "";
    const audioLangs = toLanguageArray(selectedQuality?.audioLangs);
    const originalLanguageSet = originalLanguage != null && String(originalLanguage).trim() !== "";
    const originalLanguageNonEnglish = originalLanguageSet && !isEnglishLanguage(originalLanguage);
    const hasEnglishAudio = audioLangs.some((language) => isEnglishLanguage(language));

    const conditionA = selectedAudioLangSet && !isEnglishLanguage(selectedAudioLang);
    const conditionB = originalLanguageNonEnglish && !hasEnglishAudio;
    const nonEnglish = conditionA || conditionB;

    return {
      nonEnglish,
      detectedLanguageName: languageName(conditionA ? selectedAudioLang : originalLanguage),
    };
  }, [selectedQuality, originalLanguage]);

  useEffect(() => {
    setDownloadConfirmVisible(false);
  }, [selectedQuality]);

  const remainingProviders = useMemo(
    () =>
      getDownloadableProviders().filter(
        (source) => source.id !== activeProviderId && !triedProviders.includes(source.id)
      ),
    [activeProviderId, triedProviders]
  );

  const currentProviderLabel =
    getProviderById(activeProviderId)?.label || activeProviderId || "This provider";

  const handleAbort = () => {
    controllerRef.current?.abort();
    onClose?.();
  };

  const handleRetry = () => {
    triedRef.current = new Set();
    setTriedProviders([]);
    startScan(activeProviderId, "retry");
  };

  const handleSoftTryAnother = () => {
    controllerRef.current?.abort();
    const tried = Array.from(triedRef.current);
    setTriedProviders(tried);
    const hasRemaining = getDownloadableProviders().some((source) => !triedRef.current.has(source.id));
    setSoftBudgetVisible(false);
    setStatus(hasRemaining ? "prompt" : "exhausted");
  };

  const handlePickProvider = (nextProviderId) => {
    if (!nextProviderId || nextProviderId === activeProviderId) return;
    setActiveProviderId(nextProviderId);
    startScan(nextProviderId, "pick");
  };

  const performDownload = async () => {
    if (!selectedQuality) return;
    if (startingRef.current) return;
    const label = selectedQuality.label || selectedQuality.quality || "";
    const dup = getDownloads().find((d) => (d.tmdbId ?? null) === (tmdbId ?? null) && (d.season ?? null) === (season ?? null) && (d.episode ?? null) === (episode ?? null) && d.quality === label && ["queued", "downloading", "paused"].includes(d.status));
    if (dup) { toast("Already downloading"); onClose?.(); return; }
    startingRef.current = true;
    const id = makeId();
    try {
      const headers = resolverHeaders || {};
      const h = (n) => { const k = Object.keys(headers).find((x) => x.toLowerCase() === n); return k ? headers[k] : ""; };
      await start({
        ...selectedQuality,
        referer: h("referer") || h("referrer"),
        userAgent: h("user-agent"),
        cookie: h("cookie"),
        bandwidth: selectedQuality.bandwidth ?? selectedQuality.avgBandwidth ?? 0,
        initUrl: selectedQuality.initUrl || "",
        id,
        tmdbId: tmdbId ?? null,
        season: season ?? null,
        episode: episode ?? null,
        title: title || "Download",
        poster: poster || "",
        label: selectedQuality.label || "",
        estBytes: selectedQuality.estBytes,
        quality: selectedQuality,
        headers,
        providerId: activeProviderId,
        embedUrl: lastResultRef.current?.embedUrl || "",
      });
      addDownload({
        id,
        tmdbId: tmdbId ?? null,
        type: normalizedType,
        season: season ?? null,
        episode: episode ?? null,
        title: title || "Download",
        poster: poster || "",
        quality: selectedQuality.label || selectedQuality.quality || "",
        status: "queued",
        progress: 0,
        providerId: activeProviderId,
        embedUrl: lastResultRef.current?.embedUrl || "",
      });
      onClose?.();
      toast("Download started");
    } catch (e) {
      startingRef.current = false;
      const result = lastResultRef.current;
      if (result?.providerId && result?.embedUrl) {
        invalidateResolveCache(result.providerId, result.embedUrl);
      }
      setError(e?.message || "Failed to start download.");
      setStatus("error");
    }
  };

  const handleDownload = () => {
    if (audioLanguageCheck.nonEnglish) {
      setDownloadConfirmVisible(true);
      return;
    }
    performDownload();
  };

  const showBestAvailable = sortedQualities.length === 1;

  return (
    <>
      <div
        onClick={handleAbort}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(6, 10, 16, 0.6)",
          zIndex: 1000,
        }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Download options"
        style={{
          position: "fixed",
          left: 0,
          right: 0,
          bottom: 0,
          margin: "0 auto",
          width: "100%",
          maxWidth: 480,
          background: "#111827",
          color: "#f3f4f6",
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          boxShadow: "0 -12px 32px rgba(0,0,0,0.35)",
          zIndex: 1001,
          padding: "16px 16px 28px",
          boxSizing: "border-box",
          transform: "translateY(0)",
        }}
      >
        <div
          style={{
            width: 40,
            height: 4,
            borderRadius: 999,
            background: "rgba(255,255,255,0.28)",
            margin: "0 auto 14px",
          }}
        />

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
          <h3 style={{ margin: 0, fontSize: 20 }}>Download</h3>
          <button
            type="button"
            onClick={handleAbort}
            aria-label="Close download options"
            style={{
              border: "none",
              background: "rgba(255,255,255,0.08)",
              color: "#fff",
              width: 32,
              height: 32,
              borderRadius: 999,
              cursor: "pointer",
            }}
          >
            ×
          </button>
        </div>

        {status === "preparing" && (
          <div style={{ display: "grid", placeItems: "center", gap: 16, minHeight: 180, padding: "12px 0" }}>
            <div
              style={{
                width: 28,
                height: 28,
                borderRadius: "50%",
                border: "3px solid rgba(255,255,255,0.25)",
                borderTopColor: "#f3f4f6",
                animation: "download-sheet-spin 0.8s linear infinite",
              }}
            />
            <div style={{ color: "#d1d5db", fontSize: 16 }}>
              {stage === "checking"
                ? "Checking connection"
                : stage === "finding"
                  ? "Finding stream"
                  : "Reading qualities"}
            </div>
            {note && (
              <div style={{ color: "#fbbf24", fontSize: 13, textAlign: "center" }}>{note}</div>
            )}
            {softBudgetVisible && stage === "finding" && (
              <div
                style={{
                  width: "100%",
                  background: "rgba(251,191,36,0.12)",
                  border: "1px solid rgba(251,191,36,0.35)",
                  borderRadius: 12,
                  padding: "12px 14px",
                  display: "grid",
                  gap: 10,
                  boxSizing: "border-box",
                }}
              >
                <div style={{ color: "#fbbf24", fontSize: 14, textAlign: "center" }}>
                  Taking longer than usual...
                </div>
                <div style={{ display: "grid", gap: 8 }}>
                  <button
                    type="button"
                    onClick={handleSoftTryAnother}
                    style={{
                      width: "100%",
                      border: "none",
                      borderRadius: 10,
                      background: "#2563eb",
                      color: "#fff",
                      fontWeight: 700,
                      fontSize: 14,
                      padding: "10px 14px",
                      cursor: "pointer",
                    }}
                  >
                    Try another provider
                  </button>
                  <button
                    type="button"
                    onClick={() => setSoftBudgetVisible(false)}
                    style={{
                      width: "100%",
                      border: "1px solid rgba(255,255,255,0.18)",
                      background: "rgba(255,255,255,0.06)",
                      color: "#f3f4f6",
                      borderRadius: 10,
                      padding: "10px 14px",
                      cursor: "pointer",
                    }}
                  >
                    Keep waiting
                  </button>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={handleAbort}
              style={{
                border: "1px solid rgba(255,255,255,0.18)",
                background: "rgba(255,255,255,0.06)",
                color: "#f3f4f6",
                borderRadius: 10,
                padding: "10px 14px",
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
          </div>
        )}

        {status === "prompt" && (
          <div style={{ display: "grid", gap: 14, minHeight: 150, padding: "12px 0" }}>
            <div style={{ color: "#fca5a5", lineHeight: 1.5 }}>
              {currentProviderLabel} isn't responding or doesn't have this title. Try another provider?
            </div>
            <div style={{ display: "grid", gap: 8 }}>
              {remainingProviders.map((source) => (
                <button
                  key={source.id}
                  type="button"
                  onClick={() => handlePickProvider(source.id)}
                  style={{
                    width: "100%",
                    border: "none",
                    borderRadius: 12,
                    background: "#2563eb",
                    color: "#fff",
                    fontWeight: 700,
                    fontSize: 15,
                    padding: "12px 16px",
                    cursor: "pointer",
                  }}
                >
                  Try {source.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleAbort}
              style={{
                border: "1px solid rgba(255,255,255,0.18)",
                background: "rgba(255,255,255,0.06)",
                color: "#f3f4f6",
                borderRadius: 10,
                padding: "10px 14px",
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
          </div>
        )}

        {status === "exhausted" && (
          <div style={{ display: "grid", gap: 16, minHeight: 150, padding: "12px 0" }}>
            <div style={{ color: "#fca5a5", lineHeight: 1.5 }}>
              {error === MSG_NO_DOWNLOAD || error === MSG_SCAN_FAILED ? error : "No provider has a downloadable stream for this title right now."}
            </div>
            <button
              type="button"
              onClick={handleRetry}
              style={{
                width: "100%",
                border: "none",
                borderRadius: 12,
                background: "#374151",
                color: "#fff",
                fontWeight: 700,
                fontSize: 16,
                padding: "14px 18px",
                cursor: "pointer",
              }}
            >
              Retry
            </button>
            <button
              type="button"
              onClick={handleRetry}
              style={{
                width: "100%",
                border: "1px solid rgba(255,255,255,0.18)",
                background: "rgba(255,255,255,0.06)",
                color: "#f3f4f6",
                borderRadius: 12,
                fontWeight: 700,
                fontSize: 16,
                padding: "14px 18px",
                cursor: "pointer",
              }}
            >
              Try again
            </button>
          </div>
        )}

        {status === "ready" && (
          <>
            {sortedQualities.length === 0 ? (
              <div style={{ display: "grid", placeItems: "center", gap: 16, minHeight: 180, padding: "12px 0" }}>
                <div style={{ color: "#d1d5db", lineHeight: 1.5, textAlign: "center" }}>
                  {MSG_NO_DOWNLOAD}
                </div>
              </div>
            ) : (
              <>
                <div style={{ marginBottom: 18 }}>
                  <div style={{ fontWeight: 700, marginBottom: 10 }}>
                    {showBestAvailable ? "Best available" : title || "Download"}
                  </div>
                  {normalizedType === "movie" && qualityAssessment && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        marginBottom: 8,
                        fontSize: 12,
                      }}
                    >
                      <span
                        style={{
                          padding: "2px 8px",
                          borderRadius: 999,
                          fontWeight: 700,
                          color: "#fff",
                          ...(qualityAssessment.tier === "hd"
                            ? { background: "#16a34a" }
                            : qualityAssessment.tier === "cam"
                              ? { background: "#d97706" }
                              : { background: "#6b7280" }),
                        }}
                      >
                        {qualityAssessment.tier === "cam"
                          ? "Likely CAM, low quality"
                          : qualityAssessment.title}
                      </span>
                      {qualityAssessment.note && (
                        <span style={{ color: "#94a3b8", fontSize: 11 }}>
                          {qualityAssessment.note}
                        </span>
                      )}
                    </div>
                  )}

                  <div style={{ fontSize: 13, color: "#cbd5e1", marginBottom: 8 }}>Quality</div>
                  <div style={{ display: "grid", gap: 8 }}>
                    {sortedQualities.map((quality) => {
                      const qualityKey = quality.id || quality.url || JSON.stringify(quality);
                      const isLive = quality.live === true;
                      const isEncrypted = quality.encrypted === true;
                      const isSelected = selectedQuality === quality;
                      const container = quality.container || "ts";
                      const codec = quality.codec || "unknown";

                      return (
                        <label
                          key={qualityKey}
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "flex-start",
                            gap: 6,
                            padding: "12px 14px",
                            borderRadius: 12,
                            background: isSelected ? "rgba(59,130,246,0.18)" : "rgba(255,255,255,0.04)",
                            border: isSelected ? "1px solid rgba(96,165,250,0.6)" : "1px solid rgba(255,255,255,0.06)",
                            cursor: isLive ? "not-allowed" : "pointer",
                            opacity: isLive ? 0.55 : 1,
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", gap: 12 }}>
                            <div style={{ display: "flex", flexDirection: "column", gap: 2, flex: 1, minWidth: 0 }}>
                              <span style={{ fontWeight: 600, fontSize: 15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                {quality.label || "Quality"}
                              </span>
                              <span style={{ fontSize: 11, color: "#8892a0", whiteSpace: "nowrap" }}>
                                {quality.resolution ? `${quality.resolution} · ${codec}` : `${codec}`}
                              </span>
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                              <span style={{ fontSize: 12, color: "#cbd5e1", whiteSpace: "nowrap" }}>
                                {formatSize(quality.estBytes)}
                              </span>
                              {isEncrypted && (
                                <span style={{ fontSize: 10, color: "#fbbf24", background: "rgba(251,191,36,0.15)", padding: "2px 6px", borderRadius: 999, whiteSpace: "nowrap" }}>
                                  Encrypted
                                </span>
                              )}
                              {isLive && (
                                <span style={{ fontSize: 10, color: "#f87171", background: "rgba(248,113,113,0.15)", padding: "2px 6px", borderRadius: 999, whiteSpace: "nowrap" }}>
                                  Live
                                </span>
                              )}
                              <input
                                type="radio"
                                name="download-quality"
                                checked={isSelected}
                                onChange={() => isLive ? undefined : setSelectedQuality(quality)}
                                disabled={isLive}
                                style={{ accentColor: "#60a5fa", width: 18, height: 18 }}
                              />
                            </div>
                          </div>
                          {isLive && (
                            <span style={{ fontSize: 11, color: "#f87171" }}>
                              Live streams can't be downloaded
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div style={{ marginBottom: 20 }}>
                  <div style={{ fontSize: 13, color: "#cbd5e1", marginBottom: 8 }}>Subtitles</div>
                  <div style={{ display: "grid", gap: 8 }}>
                    {subtitleOptions.map((subtitle) => {
                      const subtitleKey = subtitle.id || subtitle.lang || subtitle.label || "none";
                      return (
                        <label
                          key={subtitleKey}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 12,
                            padding: "10px 12px",
                            borderRadius: 12,
                            background: selectedSubtitle === subtitleKey ? "rgba(59,130,246,0.2)" : "rgba(255,255,255,0.05)",
                            border: selectedSubtitle === subtitleKey ? "1px solid rgba(96,165,250,0.6)" : "1px solid rgba(255,255,255,0.06)",
                            cursor: "pointer",
                          }}
                        >
                          <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            <input
                              type="radio"
                              name="download-subtitle"
                              checked={selectedSubtitle === subtitleKey}
                              onChange={() => setSelectedSubtitle(subtitleKey)}
                              style={{ accentColor: "#60a5fa" }}
                            />
                            <span>{subtitle.label || subtitle.lang || "None"}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {qualityAssessment?.tier === "cam" && (
                  <div
                    style={{
                      background: "rgba(217,119,6,0.15)",
                      border: "1px solid rgba(217,119,6,0.35)",
                      borderRadius: 10,
                      padding: "10px 14px",
                      marginBottom: 12,
                      fontSize: 13,
                      color: "#fbbf24",
                      lineHeight: 1.4,
                    }}
                  >
                    ⚠️ This title may be a camera recording. Quality may be low.
                  </div>
                )}
                {audioLanguageCheck.nonEnglish && (
                  <div
                    style={{
                      background: "rgba(217,119,6,0.15)",
                      border: "1px solid rgba(217,119,6,0.35)",
                      borderRadius: 10,
                      padding: "10px 14px",
                      marginBottom: 12,
                      fontSize: 13,
                      color: "#fbbf24",
                      lineHeight: 1.4,
                    }}
                  >
                    This title may not have English audio (detected: {audioLanguageCheck.detectedLanguageName || "Unknown"}).
                  </div>
                )}
                {downloadConfirmVisible ? (
                  <div style={{ display: "grid", gap: 12 }}>
                    <div style={{ fontSize: 15, fontWeight: 700 }}>Download anyway?</div>
                    <div style={{ display: "flex", gap: 10 }}>
                      <button
                        type="button"
                        onClick={() => setDownloadConfirmVisible(false)}
                        style={{
                          flex: 1,
                          border: "1px solid rgba(255,255,255,0.18)",
                          borderRadius: 12,
                          background: "rgba(255,255,255,0.08)",
                          color: "#fff",
                          fontWeight: 700,
                          fontSize: 16,
                          padding: "14px 18px",
                          cursor: "pointer",
                        }}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDownloadConfirmVisible(false);
                          performDownload();
                        }}
                        style={{
                          flex: 1,
                          border: "none",
                          borderRadius: 12,
                          background: "#2563eb",
                          color: "#fff",
                          fontWeight: 700,
                          fontSize: 16,
                          padding: "14px 18px",
                          cursor: "pointer",
                        }}
                      >
                        Download
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleDownload}
                    style={{
                      width: "100%",
                      border: "none",
                      borderRadius: 12,
                      background: "#2563eb",
                      color: "#fff",
                      fontWeight: 700,
                      fontSize: 16,
                      padding: "14px 18px",
                      cursor: "pointer",
                    }}
                  >
                    {qualityAssessment?.tier === "cam" ? "Download anyway" : "Download"}
                  </button>
                )}
              </>
            )}
          </>
        )}

        {status === "error" && (
          <div style={{ display: "grid", gap: 16, minHeight: 150, padding: "12px 0" }}>
            <div style={{ color: "#fca5a5", lineHeight: 1.5 }}>{error || "Unable to prepare download options."}</div>
            <button
              type="button"
              onClick={handleRetry}
              style={{
                width: "100%",
                border: "none",
                borderRadius: 12,
                background: "#374151",
                color: "#fff",
                fontWeight: 700,
                fontSize: 16,
                padding: "14px 18px",
                cursor: "pointer",
              }}
            >
              Retry
            </button>
          </div>
        )}
      </div>

      <style>{`
        @keyframes download-sheet-spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </>
  );
}