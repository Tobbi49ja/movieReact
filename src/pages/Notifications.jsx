import { useEffect, useRef } from "react";
import { Navigate, useNavigate, matchPath } from "react-router-dom";
import { Browser } from "@capacitor/browser";
import useNotifications from "../hooks/useNotifications";
import { isApp } from "../lib/platform";
import { useAuth } from "../context/AuthContext";

const ROUTE_PATTERNS = [
  "/", "/movies", "/tvshows", "/search", "/livetv",
  "/genres/:genre", "/sitemap", "/terms", "/privacy", "/copyright",
  "/contact", "/faq", "/about", "/history", "/watch/:id", "/tv/:id",
  "/login", "/register", "/watchlist", "/downloads", "/settings",
  "/notifications", "/admin",
];

const INTERNAL_DOMAINS = [
  window.location.origin,
  "https://moviereact-zzye.onrender.com",
];

function routeExists(pathname) {
  return ROUTE_PATTERNS.some((pattern) => matchPath(pathname, pattern));
}

function relativeTime(iso) {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "";
  const diff = Math.max(0, Date.now() - then);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

function NotificationItem({ item, markRead }) {
  const navigate = useNavigate();
  const inner = (
    <>
      <div className="notif-title">{item.title}</div>
      <p className="notif-body">{item.body}</p>
      <div className="notif-time">{relativeTime(item.createdAt)}</div>
      {item.unread && <span className="notif-dot" />}
    </>
  );

  const handleTap = () => {
    markRead();
    const link = item.link;
    if (!link) return;

    if (link.startsWith("/")) {
      const pathname = link.split("?")[0];
      navigate(routeExists(pathname) ? link : "/", { replace: true });
      return;
    }

    try {
      const url = new URL(link);
      const internal =
        url.origin === window.location.origin ||
        INTERNAL_DOMAINS.includes(url.origin);
      if (internal) {
        const path = url.pathname + url.search;
        navigate(routeExists(url.pathname) ? path : "/", { replace: true });
        return;
      }
      if (isApp) {
        Browser.open({ url: link }).catch(() => {});
        return;
      }
      window.open(link, "_blank", "noopener,noreferrer");
      return;
    } catch {
      // not an absolute URL — treat as a relative path
    }

    let target = link;
    if (!target.startsWith("/")) target = "/" + target;
    if (routeExists(target)) {
      navigate(target, { replace: true });
    } else {
      console.warn("notif link has no route:", link);
      navigate("/", { replace: true });
    }
  };

  return (
    <div
      className="notif-item"
      onClick={handleTap}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter") handleTap();
      }}
    >
      {inner}
    </div>
  );
}

export default function Notifications() {
  const { user } = useAuth();
  const {
    items,
    loading,
    error,
    markAllSeen,
    fetchItems,
    replies,
    refreshReplies,
    markComplaintSeen,
  } = useNotifications();
  const navigate = useNavigate();
  const markedRef = useRef(false);

  useEffect(() => {
    fetchItems({ force: true });
    if (user) refreshReplies();
  }, [fetchItems, refreshReplies, user]);

  useEffect(() => {
    if (!loading && items.length > 0 && !markedRef.current) {
      markedRef.current = true;
      markAllSeen();
    }
  }, [loading, items.length, markAllSeen]);

  if (typeof document !== "undefined" && document.documentElement.dataset.app !== "true") {
    return <Navigate to="/" replace />;
  }

  return (
    <main className="notif-page">
      <h1 className="notif-heading">Notifications</h1>

      {user && replies.filter((item) => item.reply).length > 0 && (
        <section aria-label="Replies to you">
          <h2 className="notif-heading">Replies to you</h2>
          {replies.filter((item) => item.reply).map((item) => (
            <div
              key={item._id}
              className="notif-item"
              role="button"
              tabIndex={0}
              onClick={() => {
                navigate("/support");
                void markComplaintSeen(item._id);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  navigate("/support");
                  void markComplaintSeen(item._id);
                }
              }}
            >
              <div className="notif-title">{item.subject}</div>
              <p className="notif-body">{item.reply}</p>
              {item.userSeenReply === false && <span className="notif-dot" />}
            </div>
          ))}
        </section>
      )}

      {loading && items.length === 0 ? (
        <div className="notif-empty">Loading…</div>
      ) : error && items.length === 0 ? (
        <div className="notif-empty">Couldn't load notifications.</div>
      ) : items.length === 0 ? (
        <div className="notif-empty">No notifications yet.</div>
      ) : (
        items.map((item) => (
          <NotificationItem
            key={item._id || item.createdAt}
            item={item}
            markRead={markAllSeen}
          />
        ))
      )}
    </main>
  );
}
