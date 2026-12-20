// src/pages/WatchPage.jsx
import { useParams } from "react-router-dom";
import { useEffect, useState, useRef, lazy, Suspense } from "react";
import toast from "react-hot-toast";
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
import { useContinueWatching } from "../hooks/useContinueWatching";
import { setImmersiveView } from "../lib/immersiveView";
import { useInView } from "../hooks/useInView";
import { cachedAxiosGet, invalidate } from "../utils/cachedAxios";
import { tmdbImg, tmdbImgSrcSet, tmdbImgForDataSaver, tmdbImgSrcSetForDataSaver } from "../utils/tmdb";
import { useDataSaver } from "../utils/dataSaver";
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

export default function WatchPage() {
  const { id } = useParams();
  const [movie, setMovie] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showTrailer, setShowTrailer] = useState(false);
  const [trailerKey, setTrailerKey] = useState(null);
  const [userReaction, setUserReaction] = useState(null);
  const [likes, setLikes] = useState(0);
  const [dislikes, setDislikes] = useState(0);
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState("");
  const [activeSource, setActiveSource] = useState(0);
  const [deviceType, setDeviceType] = useState("");
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [similarMovies, setSimilarMovies] = useState([]);
  const [commentsLoaded, setCommentsLoaded] = useState(false);

  const socketRef = useRef(null);
  const trailerRef = useRef(null);
  const trailerIframeRef = useRef(null);
  const iframeRef = useRef(null);
  const playerWrapRef = useRef(null);
  const commentsSectionRef = useRef(null);
  const foundStreamsRef = useRef([]);
  const offlineFallbackTimerRef = useRef(null);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [reloading, setReloading] = useState(false);
  const [isImmersive, setIsImmersive] = useState(false);
  const [useOfflinePlay, setUseOfflinePlay] = useState(false);
  useEffect(() => {
    setUseOfflinePlay(false);
  }, [id]);

  const clearOfflineFallbackTimer = () => {
    if (offlineFallbackTimerRef.current) {
      clearTimeout(offlineFallbackTimerRef.current);
      offlineFallbackTimerRef.current = null;
    }
  };

  const handleOfflineFallback = () => {
    clearOfflineFallbackTimer();
    setUseOfflinePlay(false);
    setIframeLoaded(true);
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

  useEffect(() => {
    setImmersiveView(isImmersive);
    return () => setImmersiveView(false);
  }, [isImmersive]);
  const TMDB_KEY = import.meta.env.VITE_TMDB_API_KEY;
  const { enabled: dataSaver } = useDataSaver();
  const downloads = useDownloads();
  const localDownload = downloads.find((item) =>
    item.type === "movie" &&
    String(item.tmdbId) === String(movie?.id) &&
    item.status === "done" &&
    item.path
  );
  const localMediaSrc = isApp && localDownload?.path ? Capacitor.convertFileSrc(localDownload.path) : "";

  const commentsInView = useInView(commentsSectionRef, { rootMargin: "300px" });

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

  const reloadPlayer = () => {
    setIframeLoaded(false);
    setReloadKey((k) => k + 1);
  };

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
  // Fetch Movie Details + trailer
  // -----------------------------
  useEffect(() => {
    const controller = new AbortController();
     const fetchMovie = async () => {
       setLoading(true);
       setError(null);
       try {
         const res = await fetch(
           `https://api.themoviedb.org/3/movie/${id}?api_key=${TMDB_KEY}&language=en-US&append_to_response=videos,credits`,
           { signal: controller.signal }
         );

         const data = await res.json();
         setMovie(data);

         const videos = Array.isArray(data?.videos?.results) ? data.videos.results : [];
         const trailer = videos.find(
           (vid) => vid.type === "Trailer" && vid.site === "YouTube"
         );
         if (trailer) setTrailerKey(trailer.key);
       } catch (err) {
         if (err.name !== "AbortError") {
           console.error("Error fetching movie:", err);
           setError(err?.message || "Failed to load movie");
         }
       } finally {
         setLoading(false);
       }
     };
    fetchMovie();
    return () => controller.abort();
  }, [id, TMDB_KEY]);

  // -----------------------------
  // Continue watching — save once after 10s of playback
  // -----------------------------
  const { saveProgress } = useContinueWatching();
  const lastSavedKeyRef = useRef(null);

  useEffect(() => {
    if (!movie?.title || !movie?.poster_path) return undefined;
    const season = undefined;
    const episode = undefined;
    const key = `movie:${id}:${season}:${episode}`;
    if (lastSavedKeyRef.current === key) return undefined;
    const timer = setTimeout(() => {
      lastSavedKeyRef.current = key;
      saveProgress({
        id,
        title: movie.title,
        poster: tmdbImg(movie.poster_path, "w342", "poster"),
        mediaType: "movie",
        season,
        episode,
        progress: 0,
        timestamp: Date.now(),
      });
    }, 10000);
    return () => clearTimeout(timer);
  }, [id, movie?.title, movie?.poster_path]);

  // Prefetch the download scan ~8s after the page opens (native app only), so the
  // Download sheet can join the in-flight scan instead of starting a new one.
  // Skipped while the sheet is open; if the title changes the old prefetch is allowed
  // to finish and a new one starts for the new title.
  useEffect(() => {
        if (!isApp) {
            return undefined;
    }
    if (!movie?.id) {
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
        const media = { tmdbId: movie?.id ?? id, type: "movie" };
                        await resolveForProvider(providerId, media, {});
      } catch {
        /* silent — prefetch must never disrupt playback */
      }
    }, 8000);
        return () => {
      cancelled = true;
      clearTimeout(timer);
          };
  }, [isApp, movie?.id, activeSource, isDownloadModalOpen]);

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

  useEffect(() => {
    setIframeLoaded(false);
  }, [id, activeSource]);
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
          `${BACKEND_URL}/api/comments/movie/${id}`,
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

    socket.emit("join_room", { contentId: id, contentType: "movie" });

    socket.on("new_comment", (comment) => {
      setComments((prev) => [comment, ...prev]);
    });

    socket.on("comment_liked", (updatedComment) => {
      setComments((prev) =>
        prev.map((c) => (c._id === updatedComment._id ? updatedComment : c))
      );
    });

    return () => {
      socket.emit("leave_room", { contentId: id, contentType: "movie" });
      socket.off("new_comment");
      socket.off("comment_liked");
      socket.disconnect();
    };
  }, [id, commentsInView]);

  // Stable device ID — generated once, lives in localStorage forever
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
          `${BACKEND_URL}/api/reactions/movie/${id}?deviceId=${deviceId}`,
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

  const refetchComments = async () => {
    if (!commentsInView) return;
    try {
      const res = await cachedAxiosGet(`${BACKEND_URL}/api/comments/movie/${id}`);
      const list = Array.isArray(res.data) ? res.data : [];
      setComments([...list].reverse());
    } catch (err) {
      if (err.name !== "AbortError") console.error("Error refetching comments:", err);
    }
  };

  const refetchReactions = async () => {
    if (!commentsInView) return;
    try {
      const res = await cachedAxiosGet(
        `${BACKEND_URL}/api/reactions/movie/${id}?deviceId=${deviceId}`
      );
      setLikes(res.data.likes);
      setDislikes(res.data.dislikes);
      setUserReaction(res.data.userReaction);
    } catch (err) {
      if (err.name !== "AbortError") console.error("Error refetching reactions:", err);
    }
  };

  // -----------------------------
  // Handlers
  // -----------------------------
  const handleReaction = async (reaction) => {
    try {
      const res = await axios.post(`${BACKEND_URL}/api/reactions`, {
        contentId: id,
        contentType: "movie",
        deviceId,
        reaction,
      });
      setLikes(res.data.likes);
      setDislikes(res.data.dislikes);
      setUserReaction(res.data.userReaction);
      invalidate(`${BACKEND_URL}/api/reactions/movie/${id}`);
      refetchReactions();
    } catch (err) {
      console.error("Error saving reaction:", err);
    }
  };

  const handleCommentSubmit = async (e) => {
    e.preventDefault();
    if (!newComment.trim()) return;

    try {
      const res = await axios.post(`${BACKEND_URL}/api/comments`, {
        contentId: id,
        contentType: "movie",
        username: deviceType,
        comment: newComment,
      });

      socketRef.current?.emit("send_comment", res.data);
      setNewComment("");
      setComments((prev) => [res.data, ...prev]);
      invalidate(`${BACKEND_URL}/api/comments/movie/${id}`);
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
      invalidate(`${BACKEND_URL}/api/comments/movie/${id}`);
      refetchComments();
    } catch (err) {
      console.error("Error liking comment:", err);
    }
  };

  useEffect(() => {
    setIframeLoaded(false);
  }, [id, activeSource]);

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
  const embedUrl = src.movieUrl(id);

  const visibleSources = SOURCES;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const preferredIndex = getPreferredProviderIndex();
    setActiveSource(preferredIndex);
  }, []);

  if (loading && !movie) return <Loader />;
  if (error) {
    return (
      <main id="main-content" className="watch-page pulldown2">
        <p className="loading">{error}</p>
        <button className="btn btn-ghost" onClick={() => window.location.reload()}>Retry</button>
      </main>
    );
  }
  if (!movie) return <p className="loading">Movie not found.</p>;

  return (
    <main id="main-content" className="watch-page pulldown2">
      <SEOHelmet item={movie} url={`https://moviereact-zzye.onrender.com/watch/${id}`} />

      <div className="watch-sticky-info">
        <h1>{movie?.title || ""}</h1>
        <p className="watch-meta">
          <strong>Release:</strong> {movie.release_date} |{" "}
          <strong>Rating:</strong> {movie.vote_average?.toFixed(1)}
        </p>
      </div>

      <div className="watch-hero">
        <img
          src={tmdbImg(movie.backdrop_path, "w780", "backdrop")}
          srcSet={`${tmdbImgSrcSet(movie.backdrop_path, ["w780", "w1280"], "backdrop")} , ${tmdbImg(movie.backdrop_path, "original", "backdrop")} 2000w`}
          sizes="(max-width: 767px) 100vw, 100vw"
          alt={movie?.title || ""}
          className="watch-bg"
          loading="lazy"
          decoding="async"
        />
        <div className="watch-overlay">
          <p>{movie.overview}</p>
        </div>
      </div>

      {/* Player Section */}
      <div className="watch-player">
        <h2>Now Playing</h2>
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
            ref={playerWrapRef}
            onClick={() => {
              if (iframeLoaded) reloadPlayer();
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
                  background: `url(${tmdbImg(movie.backdrop_path, "w780", "backdrop")}) center/cover no-repeat`,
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
                key={`${activeSource}-${reloadKey}`}
                reloadKey={reloadKey}
                iframeRef={iframeRef}
                src={embedUrl}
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
        <div className="player-actions">
          <button className="fullscreen-btn" onClick={handleFullscreen} aria-label="Fullscreen">
            <FiMaximize /> Fullscreen
          </button>
          <button
            className="fullscreen-btn"
            onClick={() => {
              setReloadKey((k) => k + 1);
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
      </div>

      {/* Reactions */}
      <div className="reaction-section" aria-label="Movie reactions">
        <button
          className={`reaction-btn ${userReaction === "like" ? "reaction-active" : ""}`}
          onClick={() => handleReaction("like")}
          aria-label="Like this movie"
          aria-pressed={userReaction === "like"}
        >
          <FiThumbsUp aria-hidden="true" />
          <span>{likes} {userReaction === "like" ? "Liked" : "Like"}</span>
        </button>
        <button
          className={`reaction-btn ${userReaction === "dislike" ? "reaction-active" : ""}`}
          onClick={() => handleReaction("dislike")}
          aria-label="Dislike this movie"
          aria-pressed={userReaction === "dislike"}
        >
          <FiThumbsDown aria-hidden="true" />
          <span>{dislikes} {userReaction === "dislike" ? "Disliked" : "Dislike"}</span>
        </button>
      </div>

      {/* Star Rating */}
      <StarRating tmdbId={id} mediaType="movie" />

      {/* Trailer Section */}
      <div className="watch-trailer" ref={trailerRef}>
        <button className="trailer-toggle" onClick={handleTrailerToggle}>
          {showTrailer ? <>Hide Trailer <FiChevronUp /></> : <>Watch Trailer <FiChevronDown /></>}
        </button>
{showTrailer && trailerKey && (
            <div className="trailer-container">
              <iframe
                ref={trailerIframeRef}
                src={`https://www.youtube.com/embed/${trailerKey}`}
                title={`${movie?.title || ""} trailer`}
                allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                allowFullScreen
                className="trailer-iframe"
                style={{ border: "none" }}
              />
            </div>
          )}
        {showTrailer && !trailerKey && <p className="no-trailer">Trailer not available.</p>}
      </div>

      {/* Comments Section */}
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
              <label htmlFor="comment-input" className="sr-only">Add a comment</label>
              <input
                id="comment-input"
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

      {/* Similar Movies */}
      <div className="similar-section" ref={commentsSectionRef}>
        {(!dataSaver || commentsInView) && similarMovies.length > 0 && (
          <>
            <h2 className="similar-title">More Like This</h2>
            <div className="similar-grid">
              {similarMovies.map((movieItem) => (
                <MovieCard
                  key={movieItem.id}
                  id={movieItem.id}
                  title={movieItem.title}
                  year={movieItem.release_date?.split("-")[0]}
                  image={tmdbImgForDataSaver(movieItem.poster_path, "poster", dataSaver)}
                  imageSrcSet={tmdbImgSrcSetForDataSaver(movieItem.poster_path, "poster", dataSaver)}
                  mediaType="movie"
                />
              ))}
            </div>
          </>
        )}
      </div>

      {isApp && isDownloadModalOpen && (
        <DownloadSheet
          tmdbId={movie?.id ?? id}
          type="movie"
          title={movie?.title || movie?.original_title || "Movie"}
          releaseDate={movie.release_date}
          runtime={movie.runtime}
          poster={movie?.poster_path ? tmdbImg(movie?.poster_path, "w342", "poster") : ""}
          originalLanguage={movie?.original_language}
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
            itemTitle={movie?.title || ""}
            sourceId={src?.id || ""}
            sourceLabel={src?.label || "this source"}
            sourceUrl={embedUrl}
            foundStreamsRef={foundStreamsRef}
          />
        </Suspense>
      )}
    </main>
  );
}
