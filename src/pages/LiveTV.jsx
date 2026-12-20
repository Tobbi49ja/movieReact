import "../styles/livetv.css";
import { useState, useEffect, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import SEOHelmet from "../components/seo/SEOHelmet";
import useSearchHistory from "../hooks/useSearchHistory";
import * as recentSearches from "../lib/recentSearches";
import { isApp } from "../lib/platform";

const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL || "https://moviereact-zzye.onrender.com";

const CATEGORY_ICONS = {
  sports: "⚽",
  kids: "🧒",
  news: "📰",
  documentary: "🎥",
  entertainment: "🎭",
  music: "🎵",
  nigerian: "🇳🇬",
};

const LIVE_RECENT_KEY = "tb_recent_livetv";

const langName = (code) => { try { return new Intl.DisplayNames(["en"], { type: "language" }).of(code) || code.toUpperCase(); } catch { return code.toUpperCase(); } };

export default function LiveTV() {
  const [categories, setCategories] = useState([]);
  const [activeCategory, setActiveCategory] = useState("sports");
  const [languages, setLanguages] = useState([]);
  const [language, setLanguage] = useState(() => { try { return localStorage.getItem("tb_livetv_lang") || ""; } catch { return ""; } });
  const [channels, setChannels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [activeChannel, setActiveChannel] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [debouncedTerm, setDebouncedTerm] = useState("");
  const searchWrapRef = useRef(null);
  const { items: recentItems, add: addRecent, remove: removeRecent, clear: clearRecent } = useSearchHistory("tobbihub_livetv_recent");
  const playerWrapperRef = useRef(null);
  const videoRef = useRef(null);
  const [streamError, setStreamError] = useState(false);
  const [videoLoading, setVideoLoading] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [recentChips, setRecentChips] = useState(() => recentSearches.getRecent(LIVE_RECENT_KEY));
  const [showAppOverlay, setShowAppOverlay] = useState(false);

  const isAppUI = typeof document !== "undefined" && document.documentElement.dataset.app === "true";

  // Fetch category list once on mount
  useEffect(() => {
    let cancelled = false;

    const fetchCategories = async () => {
      try {
        const res = await fetch(`${BACKEND_URL}/api/livetv/categories`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!cancelled) setCategories(data.categories || []);
      } catch (err) {
        console.error("Failed to load Live TV categories:", err.message);
        if (!cancelled) setCategories(Object.keys(CATEGORY_ICONS));
      }
    };

    fetchCategories();
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch language list once on mount
  useEffect(() => {
    let cancelled = false;

    const fetchLanguages = async () => {
      try {
        const res = await fetch(`${BACKEND_URL}/api/livetv/languages`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!cancelled) setLanguages((data.languages || []).slice(0, 12));
      } catch {
        // leave languages as []
      }
    };

    fetchLanguages();
    return () => {
      cancelled = true;
    };
  }, []);

  // Reset pagination when the category changes
  useEffect(() => {
    setPage(1);
  }, [activeCategory, language]);

  // Fetch channels for category + page (append when paging, replace on category change)
  useEffect(() => {
    let cancelled = false;

    const fetchChannels = async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `${BACKEND_URL}/api/livetv/channels?category=${activeCategory}&page=${page}&limit=24${language ? `&language=${encodeURIComponent(language)}` : ""}`
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (cancelled) return;
        setTotal(data.total || 0);
        setChannels((prev) => (page === 1 ? data.channels || [] : [...prev, ...(data.channels || [])]));
      } catch (err) {
        console.error("Failed to load Live TV channels:", err.message);
        if (!cancelled) {
          setChannels([]);
          setTotal(0);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchChannels();
    return () => {
      cancelled = true;
    };
  }, [activeCategory, page, language]);

  // Search across all categories
  useEffect(() => {
    let cancelled = false;

    const runSearch = async () => {
      const q = searchTerm.trim();
      if (!q) return;
      try {
        const res = await fetch(`${BACKEND_URL}/api/livetv/search?q=${encodeURIComponent(q)}${language ? `&language=${encodeURIComponent(language)}` : ""}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!cancelled) {
          setChannels(data.channels || []);
          setTotal(0);
          setLoading(false);
        }
      } catch (err) {
        console.error("Live TV search failed:", err.message);
        if (!cancelled) setChannels([]);
      }
    };

    runSearch();
    return () => {
      cancelled = true;
    };
  }, [searchTerm, language]);

  // Clear the stream error whenever a different channel is selected
  useEffect(() => {
    setStreamError(false);
  }, [activeChannel]);

  // Bring the inline player into view after it renders (app mode only)
  useEffect(() => {
    if (!isAppUI || !activeChannel) return;
    playerWrapperRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [activeChannel, isAppUI]);

  // Lock page scroll while the app player overlay is open
  useEffect(() => {
    if (!isAppUI || !activeChannel) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [activeChannel, isAppUI]);

  // Attach HLS playback in the app shell; the web path keeps the <video><source> markup
  useEffect(() => {
    if (!isAppUI || !activeChannel) return;
    const video = videoRef.current;
    if (!video) return;

    const url = activeChannel.url;
    let hls = null;
    let disposed = false;
    let networkRetried = false;
    let mediaRetried = false;
    let playTimer = null;

    setStreamError(false);
    setVideoLoading(true);

    const onPlaying = () => {
      clearTimeout(playTimer);
      setStreamError(false);
      setVideoLoading(false);
    };

    const fail = () => {
      if (disposed) return;
      clearTimeout(playTimer);
      setVideoLoading(false);
      setStreamError(true);
    };

    const playNative = () => {
      video.src = url;
      video.play().catch(() => {});
    };

    const fallbackToNative = () => {
      try {
        hls?.destroy();
      } catch {
        // ignore
      }
      hls = null;
      playNative();
    };

    video.addEventListener("playing", onPlaying);
    video.addEventListener("error", fail);
    playTimer = setTimeout(fail, 12000);

    (async () => {
      // Stage 3b: try the native HLS player first (app shell only; this effect
      // is already gated on isAppUI). Fall through to inline hls.js below only
      // when the native call rejects.
      try {
        const { playStream } = await import("../lib/downloader");
        await playStream({ url, title: activeChannel.name });
        if (disposed) return;
        clearTimeout(playTimer);
        setStreamError(false);
        setVideoLoading(false);
        setActiveChannel(null);
        return;
      } catch {
        if (disposed) return;
      }

      try {
        const Hls = (await import("hls.js")).default;
        if (disposed) return;

        if (Hls.isSupported()) {
          hls = new Hls({
            startLevel: 0,
            maxBufferLength: 10,
            manifestLoadingTimeOut: 8000,
            manifestLoadingMaxRetry: 1,
            levelLoadingTimeOut: 8000,
            fragLoadingTimeOut: 10000,
            enableWorker: true,
          });
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            video.play().catch(() => {});
          });
          hls.on(Hls.Events.ERROR, (_event, data) => {
            if (!data || !data.fatal) return;
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR && !networkRetried) {
              networkRetried = true;
              hls.startLoad();
              return;
            }
            if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !mediaRetried) {
              mediaRetried = true;
              hls.recoverMediaError();
              return;
            }
            fallbackToNative();
          });
          hls.loadSource(url);
          hls.attachMedia(video);
        } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
          playNative();
        } else {
          fail();
        }
      } catch {
        fallbackToNative();
      }
    })();

    return () => {
      disposed = true;
      clearTimeout(playTimer);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("error", fail);
      try {
        hls?.destroy();
      } catch {
        // ignore
      }
      hls = null;
      video.removeAttribute("src");
      video.load();
      setVideoLoading(false);
    };
  }, [isAppUI, activeChannel, retryNonce]);

  // Refresh the app recent-searches chips when the field opens
  useEffect(() => {
    if (isAppUI && searchOpen) setRecentChips(recentSearches.getRecent(LIVE_RECENT_KEY));
  }, [isAppUI, searchOpen]);

  const visibleChannels = searchTerm.trim()
    ? channels.filter((c) => c.name.toLowerCase().includes(searchTerm.trim().toLowerCase()))
    : channels;

  useEffect(() => {
    const t = setTimeout(() => setDebouncedTerm(searchTerm), 200);
    return () => clearTimeout(t);
  }, [searchTerm]);

  useEffect(() => {
    const onDoc = (e) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) setSearchOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const suggestions = useMemo(() => {
    const q = debouncedTerm.trim().toLowerCase();
    if (!q) return { recents: recentItems.slice(0, 8), names: [] };
    const recents = recentItems.filter((r) => r.toLowerCase().includes(q)).slice(0, 5);
    const seen = new Set(recents.map((r) => r.toLowerCase()));
    const names = [];
    for (const ch of channels) {
      const n = ch?.name || "";
      const ln = n.toLowerCase();
      if (!ln.includes(q) || seen.has(ln)) continue;
      seen.add(ln);
      names.push(n);
      if (names.length >= 5) break;
    }
    return { recents, names };
  }, [debouncedTerm, recentItems, channels]);

  const showRecentChips =
    isAppUI && searchOpen && !searchTerm.trim() && recentChips.length > 0;

  const showDropdown = searchOpen && (searchTerm.trim() === ""
    ? !showRecentChips && recentItems.length > 0
    : (suggestions.recents.length + suggestions.names.length) > 0);

  const commitSearch = (q) => {
    const v = String(q || "").trim();
    if (v.length >= 2) {
      addRecent(v);
      setRecentChips(recentSearches.addRecent(LIVE_RECENT_KEY, v));
    }
    setSearchTerm(v);
    setSearchOpen(false);
  };

  const handleClearRecentChips = () => {
    recentSearches.clearRecent(LIVE_RECENT_KEY);
    setRecentChips([]);
  };

  const pickRecentChip = (q) => {
    const v = String(q || "").trim();
    if (!v) return;
    setSearchTerm(v);
    setRecentChips(recentSearches.addRecent(LIVE_RECENT_KEY, v));
    setSearchOpen(false);
  };

  const pickSuggestion = (q) => {
    commitSearch(q);
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitSearch(searchTerm);
    } else if (e.key === "Escape") {
      setSearchOpen(false);
    }
  };

  const player = activeChannel ? (
    <div className="livetv-player-wrapper" ref={playerWrapperRef}>
      <h2>{activeChannel.name}</h2>
      {isAppUI ? (
        <>
          <video
            key={`${activeChannel.url}-${retryNonce}`}
            ref={videoRef}
            controls
            playsInline
            autoPlay
            className="livetv-video"
          />
          {videoLoading && <span className="livetv-loading">Loading…</span>}
        </>
      ) : (
        <video
          key={`${activeChannel.url}-${retryNonce}`}
          controls
          autoPlay
          playsInline={isAppUI}
          className="livetv-video"
          onError={() => alert("Stream unavailable. Try another channel.")}
        >
          <source src={activeChannel.url} type="application/x-mpegURL" />
        </video>
      )}
      {isAppUI && streamError && (
        <div className="livetv-stream-error">
          <p>Stream unavailable. Try again.</p>
          <button
            type="button"
            className="livetv-retry-btn"
            onClick={() => {
              setStreamError(false);
              setRetryNonce((n) => n + 1);
            }}
          >
            Retry
          </button>
        </div>
      )}
      <button className="livetv-close" onClick={() => setActiveChannel(null)}>✕ Close</button>
    </div>
  ) : null;

  return (
    <div className="livetv-page">
      <SEOHelmet
        title="Live TV - Watch Free Live Channels Online | Tobbihub"
        description="Stream free live TV channels — sports, news, kids, documentary, entertainment and Nigerian channels."
      />

      <h1 className="livetv-title">Live TV</h1>
      <p className="livetv-subtitle">Free live channels, updated daily.</p>

      {languages.length > 0 && (
        <select className="livetv-lang" value={language}
          onChange={(e) => { const v = e.target.value; setLanguage(v); try { localStorage.setItem("tb_livetv_lang", v); } catch {} }}>
          <option value="">All languages</option>
          {languages.map((l) => (
            <option key={l.code} value={l.code}>{`${langName(l.code)} (${l.count})`}</option>
          ))}
        </select>
      )}

      {/* Search */}
      <div className="livetv-search-wrap" ref={searchWrapRef}>
        <div className="livetv-search">
          <input
            type="search"
            placeholder="Search channels..."
            value={searchTerm}
            onChange={(e) => { setSearchTerm(e.target.value); setSearchOpen(true); }}
            onFocus={() => setSearchOpen(true)}
            onKeyDown={handleSearchKeyDown}
          />
        </div>
        {showDropdown && (
          <div className="livetv-search-dropdown">
            {searchTerm.trim() === "" ? (
              <>
                <div className="livetv-search-header">
                  <span>Recent searches</span>
                  <button type="button" className="livetv-search-clear" onMouseDown={(e) => { e.preventDefault(); clearRecent(); }}>Clear all</button>
                </div>
                {suggestions.recents.map((r) => (
                  <div key={`r-${r}`} className="livetv-search-row">
                    <button type="button" className="livetv-search-item" onMouseDown={(e) => { e.preventDefault(); pickSuggestion(r); }}>{r}</button>
                    <button type="button" className="livetv-search-remove" aria-label={`Remove ${r}`} onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); removeRecent(r); }}>×</button>
                  </div>
                ))}
              </>
            ) : (
              <>
                {suggestions.recents.length > 0 && (
                  <>
                    <div className="livetv-search-header"><span>Recent searches</span></div>
                    {suggestions.recents.map((r) => (
                      <div key={`r-${r}`} className="livetv-search-row">
                        <button type="button" className="livetv-search-item" onMouseDown={(e) => { e.preventDefault(); pickSuggestion(r); }}>{r}</button>
                        <button type="button" className="livetv-search-remove" aria-label={`Remove ${r}`} onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); removeRecent(r); }}>×</button>
                      </div>
                    ))}
                  </>
                )}
                {suggestions.names.map((n) => (
                  <div key={`n-${n}`} className="livetv-search-row">
                    <button type="button" className="livetv-search-item" onMouseDown={(e) => { e.preventDefault(); pickSuggestion(n); }}>{n}</button>
                  </div>
                ))}
              </>
            )}
          </div>
        )}
        {showRecentChips && (
          <div className="recent-panel">
            <div className="recent-head">
              <span>Recent</span>
              <button type="button" className="recent-clear" onClick={handleClearRecentChips}>
                Clear
              </button>
            </div>
            {recentChips.map((q) => (
              <button key={q} type="button" className="recent-chip" onClick={() => pickRecentChip(q)}>
                {q}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Active channel player */}
      {isAppUI && activeChannel ? createPortal(player, document.body) : player}

      {/* Category tabs */}
      <div className="livetv-tabs">
        {categories.map((cat) => (
          <button
            key={cat}
            className={activeCategory === cat ? "livetv-tab active" : "livetv-tab"}
            onClick={() => {
              setActiveCategory(cat);
              setPage(1);
            }}
          >
            {CATEGORY_ICONS[cat]} {cat.charAt(0).toUpperCase() + cat.slice(1)}
          </button>
        ))}
      </div>

      {/* Channel grid */}
      {loading ? (
        <div className="livetv-grid">
          {[...Array(12)].map((_, i) => (
            <div key={i} className="channel-card skeleton" />
          ))}
        </div>
      ) : (
        <div className="livetv-grid">
          {visibleChannels.map((ch, i) => (
            <div key={`${ch.name}-${i}`} className="channel-card" onClick={() => { if (!isApp) { setShowAppOverlay(true); return; } const q = searchTerm.trim(); if (q.length >= 2) { addRecent(q); setRecentChips(recentSearches.addRecent(LIVE_RECENT_KEY, q)); } setActiveChannel(ch); }}>
              <img src={ch.logo} alt={ch.name} onError={(e) => (e.target.style.display = "none")} />
              <span>{ch.name}</span>
              <span className="live-badge">🔴 LIVE</span>
            </div>
          ))}
        </div>
      )}

      {!isApp && showAppOverlay && (
        <div className="livetv-app-overlay" role="presentation" onClick={() => setShowAppOverlay(false)}>
          <div className="livetv-app-overlay-card" role="dialog" aria-modal="true" aria-labelledby="livetv-app-overlay-title" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="livetv-app-overlay-close" aria-label="Close" onClick={() => setShowAppOverlay(false)}>×</button>
            <p id="livetv-app-overlay-title">Live TV works best on the app. Get the Tobbihub app to watch.</p>
            <a className="livetv-app-overlay-link" href="https://moviereact-zzye.onrender.com/app/tobbihub.apk" download rel="noopener">Get the app</a>
            <button type="button" className="livetv-app-overlay-close-text" onClick={() => setShowAppOverlay(false)}>Close</button>
          </div>
        </div>
      )}

      {/* Load more */}
      {!searchTerm.trim() && channels.length < total && (
        <button className="load-more-btn" onClick={() => setPage((p) => p + 1)} disabled={loading}>
          {loading ? "Loading…" : "Load More"}
        </button>
      )}
    </div>
  );
}
