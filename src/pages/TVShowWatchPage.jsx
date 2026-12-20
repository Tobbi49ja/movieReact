// src/pages/TVShowWatchPage.jsx
import { useParams } from "react-router-dom";
import { useEffect, useState, useRef, lazy, Suspense } from "react";
import toast from "react-hot-toast";
import { setImmersiveView } from "../lib/immersiveView";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import axios from "axios";
import { io } from "socket.io-client";
import Loader from "../components/Loader";
import {
  FiChevronDown,
  FiChevronUp,
  FiThumbsUp,
  FiThumbsDown,
  FiMaximize,
  FiDownload,
} from "react-icons/fi";
import SEOHelmet from "../components/seo/SEOHelmet";
const AppPromptModal = lazy(() => import("../components/AppPromptModal"));
import StarRating from "../components/StarRating";
import { tmdbImg, tmdbImgSrcSet, tmdbImgForDataSaver, tmdbImgSrcSetForDataSaver } from "../utils/tmdb";
import { useInView } from "../hooks/useInView";
import { useContinueWatching } from "../hooks/useContinueWatching";
import { cachedAxiosGet, invalidate } from "../utils/cachedAxios";
import { useDataSaver } from "../utils/dataSaver";
import { useContentMode } from "../context/ContentModeContext";
import MovieCard from "../components/MovieCard";
import DownloadSheet from "../components/DownloadSheet";
import ProviderPlayer from "../components/ProviderPlayer";
import useDownloads from "../hooks/useDownloads";
import { isApp, NATIVE_POPUP_GUARD } from "../lib/platform";
import { PROVIDER_SOURCES, getDownloadProviderId, buildProviderEmbedUrl } from "../lib/providerUrls";
import { resolveForProvider } from "../lib/resolver";
import { checkConnection } from "../utils/netCheck";
import { enterFullscreen, exitFullscreen } from "../lib/immersive";

// -----------------------------
// Dynamic backend URL
// -----------------------------
const BACKEND_URL = import.meta.env.VITE_BACKEND_URL ||
  (import.meta.env.DEV ? "http://localhost:3001" : "https://moviereact-zzye.onrender.com");

export default function TVShowWatchPage() {
  const { id } = useParams();
  const API_KEY = import.meta.env.VITE_TMDB_API_KEY;

  const [show, setShow] = useState(null);
  const [seasons, setSeasons] = useState([]);
  const [selectedSeason, setSelectedSeason] = useState(1);
  const [episodes, setEpisodes] = useState([]);
  const [selectedEpisode, setSelectedEpisode] = useState(null);
  const [trailerKey, setTrailerKey] = useState(null);
  const [showTrailer, setShowTrailer] = useState(false);
  const [showEpisodePanel, setShowEpisodePanel] = useState(false);
  const [useOfflinePlay, setUseOfflinePlay] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showLoading, setShowLoading] = useState(true);
  const [error, setError] = useState(null);
  const [userReaction, setUserReaction] = useState(null);
  const [likes, setLikes] = useState(0);
  const [dislikes, setDislikes] = useState(0);
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState("");
  const [deviceType, setDeviceType] = useState("");
  const [activeSource, setActiveSource] = useState(0);
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  useEffect(() => {
    setUseOfflinePlay(false);
  }, [selectedSeason, selectedEpisode?.episode_number]);
  const [autoNextCountdown, setAutoNextCountdown] = useState(null);
  const [commentsLoaded, setCommentsLoaded] = useState(false);
  const [similarShows, setSimilarShows] = useState([]);
  const [isImmersive, setIsImmersive] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [reloading, setReloading] = useState(false);
  useEffect(() => {
    setImmersiveView(isImmersive);
    return () => setImmersiveView(false);
  }, [isImmersive]);

  const socketRef = useRef(null);
  const trailerRef = useRef(null);
  const trailerIframeRef = useRef(null);
  const iframeRef = useRef(null);
  const playerWrapRef = useRef(null);
  const commentsSectionRef = useRef(null);
  const foundStreamsRef = useRef([]);
  const offlineFallbackTimerRef = useRef(null);
  const [commentsInView, setCommentsInView] = useState(false);

  const clearOfflineFallbackTimer = () => {
    if (offlineFallbackTimerRef.current) {
      clearTimeout(offlineFallbackTimerRef.current);
      offlineFallbackTimerRef.current = null;
    }
  };

  const handleOfflineFallback = () => {
    clearOfflineFallbackTimer();
    setUseOfflinePlay(false);
    toast("Downloaded file can't be played. Streaming instead.");
  };

  const startOfflineFallbackTimer = () => {
    clearOfflineFallbackTimer();
    offlineFallbackTimerRef.current = setTimeout(handleOfflineFallback, 6000);
  };

  useEffect(() => {
    if (!useOfflinePlay) {
      clearOfflineFallbackTimer();
      return undefined;
    }
    startOfflineFallbackTimer();
    return clearOfflineFallbackTimer;
  }, [useOfflinePlay]);

  const inView = useInView(commentsSectionRef, { rootMargin: "300px" });
  const { enabled: dataSaver } = useDataSaver();
  const { mode } = useContentMode();
  const downloads = useDownloads();
  const localDownload = !selectedEpisode || show?.id == null
    ? null
    : downloads.find((item) =>
        item.type === "tv" &&
        String(item.tmdbId) === String(show?.id) &&
        item.season == selectedSeason &&
        Number(item.episode) === Number(selectedEpisode.episode_number) &&
        item.status === "done" &&
        Boolean(item.path)
      ) || null;
  const localMediaSrc = isApp && localDownload?.path ? Capacitor.convertFileSrc(localDownload.path) : "";
  useEffect(() => { setCommentsInView(inView); }, [inView]);

  // -----------------------------
  // Detect device type (persisted in localStorage)
  // -----------------------------
  useEffect(() => {
    let storedName = localStorage.getItem("tobbihub_username");
    if (!storedName) {
      const ua = navigator.userAgent.toLowerCase();
      let prefix = "user";
      if (ua.includes("android")) prefix = "android_user";
      else if (ua.includes("iphone")) prefix = "iphone_user";
      else if (ua.includes("samsung")) prefix = "samsung_user";
      storedName = `${prefix}_${Math.floor(Math.random() * 9000 + 1000)}`;
      localStorage.setItem("tobbihub_username", storedName);
    }
    setDeviceType(storedName);
  }, []);



  // -----------------------------
  // Fetch show details + trailer
  // -----------------------------
  useEffect(() => {
    const controller = new AbortController();
     const fetchShow = async () => {
       setShowLoading(true);
       setError(null);
       try {
         const res = await fetch(
           `https://api.themoviedb.org/3/tv/${id}?api_key=${API_KEY}&language=en-US&append_to_response=videos`,
           { signal: controller.signal }
         );

         const showData = await res.json();

         setShow(showData);
         const seasonList = Array.isArray(showData?.seasons) ? showData.seasons : [];
         setSeasons(seasonList);
         setSelectedSeason(seasonList[0]?.season_number || 1);

         const videos = Array.isArray(showData?.videos?.results) ? showData.videos.results : [];
         const trailer = videos.find(
           (vid) => vid.type === "Trailer" && vid.site === "YouTube"
         );
         if (trailer) setTrailerKey(trailer.key);
       } catch (err) {
         if (err.name !== "AbortError") {
           console.error("Error fetching TV show:", err);
           setError(err?.message || "Failed to load show");
         }
       } finally {
         setShowLoading(false);
       }
     };
    fetchShow();
    return () => controller.abort();
  }, [id, API_KEY]);

  useEffect(() => {
    if (dataSaver && !commentsInView) return;
    const controller = new AbortController();
    const fetchSimilar = async () => {
      try {
        if (mode === "nollywood") {
          const today = new Date().toISOString().slice(0, 10);
          const res = await cachedAxiosGet(
            `https://api.themoviedb.org/3/discover/tv?api_key=${API_KEY}&language=en-US&with_origin_country=NG&sort_by=popularity.desc&first_air_date.lte=${today}&page=1`,
            { signal: controller.signal }
          );
          const list = Array.isArray(res.data?.results)
            ? res.data.results.filter((s) => String(s.id) !== String(id)).slice(0, 12)
            : [];
          setSimilarShows(list);
          return;
        }
        const res = await cachedAxiosGet(
          `https://api.themoviedb.org/3/tv/${id}/similar?api_key=${API_KEY}&language=en-US&page=1`,
          { signal: controller.signal }
        );
        const list = Array.isArray(res.data?.results)
          ? res.data.results.filter((s) => String(s.id) !== String(id)).slice(0, 12)
          : [];
        setSimilarShows(list);
      } catch (err) {
        if (err.name !== "AbortError") console.error("Error fetching similar shows:", err);
      }
    };
    fetchSimilar();
    return () => controller.abort();
  }, [id, API_KEY, dataSaver, commentsInView, mode]);
  useEffect(() => {
    const controller = new AbortController();
    const fetchEpisodes = async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `https://api.themoviedb.org/3/tv/${id}/season/${selectedSeason}?api_key=${API_KEY}&language=en-US`,
          { signal: controller.signal }
        );
        const data = await res.json();
        const episodeList = Array.isArray(data?.episodes) ? data.episodes : [];
        setEpisodes(episodeList);
        setSelectedEpisode(episodeList[0] || null);
      } catch (err) {
        if (err.name !== "AbortError") console.error("Error fetching episodes:", err);
      } finally {
        setLoading(false);
      }
    };
    if (selectedSeason) fetchEpisodes();
    return () => controller.abort();
  }, [selectedSeason, id, API_KEY]);

  // -----------------------------
  // Continue watching — save once after 10s of playback
  // -----------------------------
  const { saveProgress } = useContinueWatching();
  const lastSavedKeyRef = useRef(null);

  useEffect(() => {
    if (!show?.name || !show?.poster_path) return undefined;
    const season = selectedSeason;
    const episode = selectedEpisode?.episode_number;
    const key = `tv:${id}:${season}:${episode}`;
    if (lastSavedKeyRef.current === key) return undefined;
    const timer = setTimeout(() => {
      lastSavedKeyRef.current = key;
      saveProgress({
        id,
        title: show.name,
        poster: tmdbImg(show.poster_path, "w342", "poster"),
        mediaType: "tv",
        season,
        episode,
        progress: 0,
        timestamp: Date.now(),
      });
    }, 10000);
    return () => clearTimeout(timer);
  }, [id, show?.name, show?.poster_path, selectedSeason, selectedEpisode?.episode_number]);

  // Prefetch the download scan ~8s after the page opens or the episode changes
  // (native app only), so the Download sheet can join the in-flight scan. Only the
  // pending timer is cancelled on change; a running prefetch is allowed to finish.
  useEffect(() => {
        if (!isApp) {
            return undefined;
    }
    if (!show?.id) {
            return undefined;
    }
    if (!selectedEpisode?.episode_number) {
            return undefined;
    }
    if (isDownloadModalOpen) {
            return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled) return;
      try {
        const connection = await checkConnection();
        if (cancelled || !connection.ok) {
                    return;
        }
        const playbackProviderId = PROVIDER_SOURCES[activeSource]?.id;
        const providerId = getDownloadProviderId(playbackProviderId);
        if (!providerId) {
                    return;
        }
        const media = {
          tmdbId: show?.id ?? id,
          type: "tv",
          season: selectedSeason,
          episode: selectedEpisode.episode_number,
        };
                        await resolveForProvider(providerId, media, {});
      } catch {
        /* silent — prefetch must never disrupt playback */
      }
    }, 8000);
        return () => {
      cancelled = true;
      clearTimeout(timer);
          };
  }, [isApp, show?.id, selectedSeason, selectedEpisode?.episode_number, activeSource, isDownloadModalOpen]);

  // -----------------------------
  // Fetch comments
  // -----------------------------
  useEffect(() => {
    if (dataSaver) {
      if (!commentsInView || !commentsLoaded) return;
    } else {
      if (!commentsInView) return;
    }
    const controller = new AbortController();
    const fetchComments = async () => {
      try {
        const res = await cachedAxiosGet(
          `${BACKEND_URL}/api/comments/tv/${id}`,
          { signal: controller.signal }
        );
        const list = Array.isArray(res.data) ? res.data : [];
        setComments([...list].reverse());
        setCommentsLoaded(true);
      } catch (err) {
        if (err.name !== "AbortError") console.error("Error loading comments:", err);
      }
    };
    fetchComments();
    return () => controller.abort();
  }, [id, commentsInView, dataSaver, commentsLoaded]);

  // -----------------------------
  // Socket.io live updates
  // -----------------------------
  useEffect(() => {
    if (dataSaver) {
      if (!commentsInView || !commentsLoaded) return;
    } else {
      if (!commentsInView) return;
    }
    const socket = io(BACKEND_URL, { transports: ["websocket"] });
    socketRef.current = socket;

    socket.emit("join_room", { contentId: id, contentType: "tv" });

    socket.on("new_comment", (comment) => {
      setComments((prev) => [comment, ...prev]);
    });

    socket.on("comment_liked", (updatedComment) => {
      setComments((prev) =>
        prev.map((c) => (c._id === updatedComment._id ? updatedComment : c))
      );
    });

    return () => {
      socket.emit("leave_room", { contentId: id, contentType: "tv" });
      socket.off("new_comment");
      socket.off("comment_liked");
      socket.disconnect();
    };
  }, [id, commentsInView]);

  // -----------------------------
  // Handlers
  // -----------------------------
  // Stable device ID
  const deviceId = (() => {
    let stored = localStorage.getItem("tobbihub_device_id");
    if (!stored) {
      stored = crypto.randomUUID
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem("tobbihub_device_id", stored);
    }
    return stored;
  })();

  // Fetch reaction counts + this user's reaction from DB
  useEffect(() => {
    if (!commentsInView) return;
    const controller = new AbortController();
    const fetchReactions = async () => {
      try {
        const res = await cachedAxiosGet(
          `${BACKEND_URL}/api/reactions/tv/${id}?deviceId=${deviceId}`,
          { signal: controller.signal }
        );
        setLikes(res.data.likes);
        setDislikes(res.data.dislikes);
        setUserReaction(res.data.userReaction);
      } catch (err) {
        if (err.name !== "AbortError") console.error("Error fetching reactions:", err);
      }
    };
    fetchReactions();
    return () => controller.abort();
  }, [id, commentsInView]);

  useEffect(() => {
    if (!isApp) return;
    const sub = App.addListener("backButton", () => {
      if (isImmersive) {
        setIsImmersive(false);
        exitFullscreen();
      }
    });
    return () => sub.remove();
  }, [isImmersive]);

  useEffect(() => {
    return () => {
      if (isImmersive) exitFullscreen();
    };
  }, [isImmersive]);

  const refetchComments = async () => {
    if (!commentsInView) return;
    try {
      const res = await cachedAxiosGet(`${BACKEND_URL}/api/comments/tv/${id}`);
      setComments(res.data);
    } catch (err) {
      if (err.name !== "AbortError") console.error("Error refetching comments:", err);
    }
  };

  const refetchReactions = async () => {
    if (!commentsInView) return;
    try {
      const res = await cachedAxiosGet(
        `${BACKEND_URL}/api/reactions/tv/${id}?deviceId=${deviceId}`
      );
      setLikes(res.data.likes);
      setDislikes(res.data.dislikes);
      setUserReaction(res.data.userReaction);
    } catch (err) {
      if (err.name !== "AbortError") console.error("Error refetching reactions:", err);
    }
  };

  const handleReaction = async (reaction) => {
    try {
      const res = await axios.post(`${BACKEND_URL}/api/reactions`, {
        contentId: id,
        contentType: "tv",
        deviceId,
        reaction,
      });
      setLikes(res.data.likes);
      setDislikes(res.data.dislikes);
      setUserReaction(res.data.userReaction);
      invalidate(`${BACKEND_URL}/api/reactions/tv/${id}`);
      refetchReactions();
    } catch (err) {
      console.error("Error saving reaction:", err);
    }
  };

  const handleFullscreen = () => {
    const el = playerWrapRef.current || iframeRef.current;
    if (!el) return;
    const fn = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
    if (fn) {
      Promise.resolve(fn.call(el)).catch(() => {
        if (!isImmersive) toggleImmersive();
      });
    } else if (!isImmersive) {
      toggleImmersive();
    }
  };

  const toggleImmersive = () => {
    const next = !isImmersive;
    setIsImmersive(next);
    if (next) enterFullscreen();
    else exitFullscreen();
  };

  const handleTrailerToggle = () => {
    setShowTrailer((prev) => {
      if (prev && trailerIframeRef.current) {
        try { trailerIframeRef.current.src = "about:blank"; } catch { /* cross-origin */ }
      }
      return !prev;
    });
    if (!showTrailer && trailerRef.current) {
      trailerRef.current.scrollIntoView({ behavior: "smooth" });
    }
  };

  const handleCommentSubmit = async (e) => {
    e.preventDefault();
    if (!newComment.trim()) return;

    try {
      const res = await axios.post(`${BACKEND_URL}/api/comments`, {
        contentId: id,
        contentType: "tv",
        username: deviceType,
        comment: newComment,
      });

      socketRef.current?.emit("send_comment", res.data);
      setNewComment("");
      setComments((prev) => [res.data, ...prev]);
      invalidate(`${BACKEND_URL}/api/comments/tv/${id}`);
      refetchComments();
    } catch (err) {
      console.error("Error posting comment:", err);
    }
  };

  const handleLikeComment = async (commentId) => {
    try {
      const res = await axios.post(
        `${BACKEND_URL}/api/comments/like/${commentId}`
      );
      socketRef.current?.emit("like_comment", res.data);
      invalidate(`${BACKEND_URL}/api/comments/tv/${id}`);
      refetchComments();
    } catch (err) {
      console.error("Error liking comment:", err);
    }
  };

  const [iframeLoaded, setIframeLoaded] = useState(false);

  useEffect(() => {
    setIframeLoaded(false);
  }, [id, activeSource, selectedSeason, selectedEpisode?.episode_number]);

  const PROVIDER_STORAGE_KEY = "tobbihub_watch_provider_v2";
  const LEGACY_PROVIDER_STORAGE_KEY = "tobbihub_watch_provider";

  const SOURCES = PROVIDER_SOURCES;

  const getPreferredProviderIndex = () => {
    const savedId = localStorage.getItem(PROVIDER_STORAGE_KEY);
    if (savedId) {
      const index = SOURCES.findIndex((source) => source.id === savedId);
      if (index >= 0) return index;
    }

    const legacySavedId = localStorage.getItem(LEGACY_PROVIDER_STORAGE_KEY);
    if (legacySavedId) {
      localStorage.removeItem(LEGACY_PROVIDER_STORAGE_KEY);
    }

    const defaultIndex = SOURCES.findIndex((source) => source.id === "vidnest");
    return defaultIndex >= 0 ? defaultIndex : 0;
  };

  const handleSourceSelect = (index) => {
    if (index < 0 || index >= SOURCES.length) return;
    const nextSource = SOURCES[index];
    setActiveSource(index);
    if (nextSource?.id) {
      localStorage.setItem(PROVIDER_STORAGE_KEY, nextSource.id);
    }
  };

  const src = SOURCES[activeSource];
  const embedUrl = src.tvUrl(id, selectedSeason, selectedEpisode?.episode_number || 1);
  const currentSource = embedUrl;

  const visibleSources = SOURCES;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const preferredIndex = getPreferredProviderIndex();
    setActiveSource(preferredIndex);
  }, []);

  const handleEpisodeSelect = (ep) => {
    setSelectedEpisode(ep);
    setShowEpisodePanel(false); // collapse after picking
  };

  if (showLoading && !show) return <Loader />;
  if (error) {
    return (
      <main id="main-content" className="watch-page pulldown2">
        <p className="loading">{error}</p>
        <button className="btn btn-ghost" onClick={() => window.location.reload()}>Retry</button>
      </main>
    );
  }
  if (!show) return <Loader />;
  return (
    <main id="main-content" className="watch-page pulldown2">
      <SEOHelmet item={show} url={`https://moviereact-zzye.onrender.com/tv/${id}`} />

      {/* Title */}
      <div className="watch-sticky-info">
        <h1 className="watch-title">{show?.name || ""}</h1>
        <p className="watch-meta">
          <strong>First Air Date:</strong> {show.first_air_date} |{" "}
          <strong>Rating:</strong> {show.vote_average?.toFixed(1)}
        </p>
      </div>

      {/* Hero */}
      <div className="watch-hero">
        <img
          src={tmdbImg(show.backdrop_path, "w780", "backdrop")}
          srcSet={`${tmdbImgSrcSet(show.backdrop_path, ["w780", "w1280"], "backdrop")} , ${tmdbImg(show.backdrop_path, "original", "backdrop")} 2000w`}
          sizes="(max-width: 767px) 100vw, 100vw"
          alt={show?.name || ""}
          className="watch-bg"
          loading="lazy"
          decoding="async"
        />
        <div className="watch-overlay">
          <p>{show.overview}</p>
        </div>
      </div>

      {/* Player — shown first so users can watch immediately */}
      <div className="watch-player">
        <h2>
          Now Playing
          {selectedEpisode && (
            <span className="now-playing-ep">
              {" "}— S{selectedSeason} E{selectedEpisode?.episode_number}: {selectedEpisode?.name || ""}
            </span>
          )}
        </h2>

        <div style={{display:'flex',gap:'8px',marginBottom:'8px',flexWrap:'wrap'}}>
          {(() => {
            return visibleSources.map((s, i) => {
              const originalIndex = SOURCES.indexOf(s);
              return (
            <button
              key={s.id}
              onClick={() => handleSourceSelect(originalIndex)}
              style={{
                padding: '6px 14px',
                borderRadius: '6px',
                border: 'none',
                background: activeSource === originalIndex ? '#e50914' : 'rgba(255,255,255,0.1)',
                color: 'white',
                cursor: 'pointer',
                fontSize: '0.8rem'
              }}
            >
              {s.label}
            </button>
              );
            });
          })()}
        </div>

        {isApp && (
          <button
            type="button"
            onClick={toggleImmersive}
            aria-label={isImmersive ? "Exit immersive" : "Enter immersive"}
            style={{
              position: "fixed",
              top: "calc(env(safe-area-inset-top, 0px) + 12px)",
              right: "12px",
              width: 44,
              height: 44,
              borderRadius: "50%",
              border: "1px solid rgba(255,255,255,0.12)",
              background: "rgba(15, 23, 42, 0.72)",
              color: "#f8fafc",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 22,
              lineHeight: 1,
              cursor: "pointer",
              zIndex: 2000,
              boxShadow: "0 8px 20px rgba(15, 23, 42, 0.3)",
            }}
          >
            {isImmersive ? "✕" : "⛶"}
          </button>
        )}

        <div className="video-container">
          {localMediaSrc && !useOfflinePlay && (
            <button
              type="button"
              className="fullscreen-btn"
              style={{ marginBottom: "0.75rem" }}
              onClick={() => setUseOfflinePlay(true)}
            >
              Play downloaded copy
            </button>
          )}
          <div
            ref={playerWrapRef}
            style={{
              position: isImmersive ? "fixed" : "relative",
              inset: isImmersive ? 0 : undefined,
              width: isImmersive ? "100%" : "100%",
              height: isImmersive ? "100%" : undefined,
              minHeight: isImmersive ? "100vh" : undefined,
              maxHeight: isImmersive ? undefined : "80svh",
              aspectRatio: isImmersive ? undefined : "16/9",
              zIndex: isImmersive ? 2147483647 : undefined,
              background: isImmersive ? "#000" : undefined,
            }}
          >
            {localMediaSrc && useOfflinePlay ? (
              <video
                key={localMediaSrc}
                src={localMediaSrc}
                controls
                playsInline
                onError={() => {
                  handleOfflineFallback();
                }}
                onPlaying={clearOfflineFallbackTimer}
                onLoadedData={clearOfflineFallbackTimer}
                onStalled={startOfflineFallbackTimer}
                onAbort={startOfflineFallbackTimer}
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', background: '#000' }}
              />
            ) : !iframeLoaded ? (
              <button
                onClick={() => setIframeLoaded(true)}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  border: 'none',
                  background: `url(${tmdbImg(show.backdrop_path, "w780", "backdrop")}) center/cover no-repeat`,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
                aria-label="Play video"
              >
                <span
                  style={{
                    width: 70,
                    height: 70,
                    borderRadius: '50%',
                    background: 'rgba(229,9,20,0.9)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 0 0 8px rgba(229,9,20,0.25)'
                  }}
                >
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="white">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                </span>
              </button>
            ) : (
              <ProviderPlayer
                key={`${activeSource}-${selectedSeason}-${selectedEpisode?.episode_number}`}
                reloadKey={reloadKey}
                iframeRef={iframeRef}
                src={embedUrl}
                title={selectedEpisode ? `S${selectedSeason} E${selectedEpisode.episode_number}` : "TV Player"}
                onLoad={() => setIframeLoaded(true)}
                sandbox={SOURCES[activeSource].sandbox}
              />
            )}
          </div>
          {reloading && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(0,0,0,0.7)',
                color: '#fff',
                fontSize: '0.9rem',
                zIndex: 10,
                pointerEvents: 'none',
              }}
            >
              Reloading player...
            </div>
          )}
        </div>
        {currentSource && (
          <div className="player-actions">
            <button className="fullscreen-btn" onClick={handleFullscreen} aria-label="Fullscreen">
              <FiMaximize /> Fullscreen
            </button>
            <button
              className="fullscreen-btn"
              onClick={() => {
                setReloadKey((k) => k + 1);
                setIframeLoaded(false);
                setReloading(true);
                setTimeout(() => setReloading(false), 1200);
              }}
              aria-label="Reload player"
              disabled={reloading}
            >
              {reloading ? "Reloading player..." : "Reload player"}
            </button>
            <button
              className="download-btn"
              onClick={() => setIsDownloadModalOpen(true)}
              aria-label="Open download options"
            >
              <FiDownload /> Download
            </button>
          </div>
        )}
      </div>

      {/* Season + Episode Selector — collapsible panel below the player */}
      <div className="episode-panel">
        {/* Season dropdown row */}
        <div className="episode-panel-header">
          <div className="season-selector">
            <label htmlFor="season-select">Season:</label>
            <select
              id="season-select"
              value={selectedSeason}
              onChange={(e) => {
                setSelectedSeason(Number(e.target.value));
                setShowEpisodePanel(true);
              }}
              aria-label="Select TV show season"
            >
              {(Array.isArray(seasons) ? seasons : []).map((season) => (
                <option key={season.id} value={season.season_number}>
                  {season?.name || ""}
                </option>
              ))}
            </select>
          </div>

          <button
            className="episode-toggle-btn"
            onClick={() => setShowEpisodePanel((prev) => !prev)}
            aria-expanded={showEpisodePanel}
            aria-controls="episode-list"
          >
            {showEpisodePanel ? (
              <>Episodes <FiChevronUp /></>
            ) : (
              <>Episodes ({episodes.length}) <FiChevronDown /></>
            )}
          </button>
        </div>

        {/* Collapsible episode list */}
        {showEpisodePanel && (
          <ul className="episode-list" id="episode-list" role="listbox" aria-label="Episodes">
            {(Array.isArray(episodes) ? episodes : []).map((ep) => (
              <li
                key={ep.id}
                role="option"
                aria-selected={selectedEpisode?.id === ep.id}
                className={`episode-row ${selectedEpisode?.id === ep.id ? "active" : ""}`}
                onClick={() => handleEpisodeSelect(ep)}
              >
                <span className="ep-number">E{ep.episode_number}</span>
                <span className="ep-name">{ep?.name || ""}</span>
                {ep.runtime && <span className="ep-runtime">{ep.runtime}m</span>}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Reactions */}
      <div className="reaction-section" aria-label="Show reactions">
        <button
          className={`reaction-btn ${userReaction === "like" ? "reaction-active" : ""}`}
          onClick={() => handleReaction("like")}
          aria-label="Like this show"
          aria-pressed={userReaction === "like"}
        >
          <FiThumbsUp aria-hidden="true" />
          <span>{likes} {userReaction === "like" ? "Liked" : "Like"}</span>
        </button>
        <button
          className={`reaction-btn ${userReaction === "dislike" ? "reaction-active" : ""}`}
          onClick={() => handleReaction("dislike")}
          aria-label="Dislike this show"
          aria-pressed={userReaction === "dislike"}
        >
          <FiThumbsDown aria-hidden="true" />
          <span>{dislikes} {userReaction === "dislike" ? "Disliked" : "Dislike"}</span>
        </button>
      </div>

      {/* Star Rating */}
      <StarRating tmdbId={id} mediaType="tv" />

      {/* Trailer */}
      <div className="watch-trailer" ref={trailerRef}>
        <button className="trailer-toggle" onClick={handleTrailerToggle}>
          {showTrailer ? <>Hide Trailer <FiChevronUp /></> : <>Watch Trailer <FiChevronDown /></>}
        </button>
{showTrailer && trailerKey && (
            <div className="trailer-container">
              <iframe
                ref={trailerIframeRef}
                src={`https://www.youtube.com/embed/${trailerKey}`}
                title={`${show?.name || ""} Trailer`}
                allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                allowFullScreen
                className="trailer-iframe"
                style={{ border: "none" }}
              />
            </div>
          )}
        {showTrailer && !trailerKey && <p className="no-trailer">Trailer not available.</p>}
      </div>

      {/* Comments */}
      <section className="comment-section" aria-label="Comments" ref={commentsSectionRef} style={{ minHeight: commentsInView ? "auto" : "200px" }}>
        <h2>Comments</h2>
        {dataSaver && !commentsLoaded ? (
          <button
            className="btn btn-ghost"
            onClick={() => {
              setCommentsLoaded(true);
            }}
            style={{ marginBottom: "1rem" }}
          >
            Load comments
          </button>
        ) : (
          <>
            <form onSubmit={handleCommentSubmit} className="comment-form">
              <label htmlFor="tv-comment-input" className="sr-only">Add a comment</label>
              <input
                id="tv-comment-input"
                type="text"
                placeholder="Add a comment..."
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                className="comment-input"
                maxLength={500}
              />
              <button type="submit" className="comment-btn">Post</button>
            </form>

            <div className="comment-list" aria-live="polite" aria-label="Comments list">
              {comments.length === 0 ? (
                <p className="no-comments">No comments yet. Be the first!</p>
              ) : (
                comments.map((c) => (
                  <div key={c._id} className="comment-item">
                    <strong>{c.username}</strong>
                    <p>{c.comment}</p>
                    <button
                      onClick={() => handleLikeComment(c._id)}
                      aria-label={`Like comment by ${c.username}, ${c.likes || 0} likes`}
                    >
                      ❤️ {c.likes || 0}
                    </button>
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </section>

      {/* Similar Shows */}
      <div className="similar-section" ref={commentsSectionRef}>
        {(!dataSaver || commentsInView) && similarShows.length > 0 && (
          <>
            <h2 className="similar-title">More Like This</h2>
            <div className="similar-grid">
              {similarShows.map((showItem) => (
                <MovieCard
                  key={showItem.id}
                  id={showItem.id}
                  title={showItem.name || showItem.title}
                  year={showItem.first_air_date?.split("-")[0]}
                  image={tmdbImgForDataSaver(showItem.poster_path, "poster", dataSaver)}
                  imageSrcSet={tmdbImgSrcSetForDataSaver(showItem.poster_path, "poster", dataSaver)}
                  mediaType="tv"
                />
              ))}
            </div>
          </>
        )}
      </div>

      {isApp && isDownloadModalOpen && (
        <DownloadSheet
          tmdbId={show?.id ?? id}
          type="tv"
          season={selectedSeason}
          episode={selectedEpisode?.episode_number}
          title={show?.name || "TV show"}
          poster={show?.poster_path ? tmdbImg(show?.poster_path, "w342", "poster") : ""}
          originalLanguage={show?.original_language}
          providerId={src?.id || ""}
          onProviderChange={(nextProviderId) => {
            const index = SOURCES.findIndex((source) => source.id === nextProviderId);
            if (index >= 0) handleSourceSelect(index);
          }}
          onClose={() => setIsDownloadModalOpen(false)}
        />
      )}

      {!isApp && (
        <Suspense fallback={null}>
          <AppPromptModal
            isOpen={isDownloadModalOpen}
            onClose={() => setIsDownloadModalOpen(false)}
            itemTitle={show?.name}
            sourceId={src?.id || ""}
            sourceLabel={src?.label || "this source"}
            sourceUrl={currentSource}
            foundStreamsRef={foundStreamsRef}
          />
        </Suspense>
      )}
    </main>
  );
}
