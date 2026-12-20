import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useContentMode } from "../context/ContentModeContext";
import { useDataSaver } from "../utils/dataSaver";
import {
  FiHome,
  FiFilm,
  FiTv,
  FiRadio,
  FiBookmark,
  FiDownload,
  FiSearch,
  FiUser,
  FiWifiOff,
  FiWifi,
} from "react-icons/fi";
import { isApp as isPlatformApp } from "../lib/platform";
import AppPillNav from "./AppPillNav";

function LegacyBottomNav() {
  const location = useLocation();
  const { user } = useAuth();
  const { mode, setMode } = useContentMode();
  const { enabled: dataSaver, toggle: toggleDataSaver } = useDataSaver();

  const isActive = (path) => location.pathname === path;

  const tabs = [
    { to: "/", label: "Home", icon: FiHome },
    { to: "/movies", label: "Movies", icon: FiFilm },
    { to: "/tvshows", label: "TV Shows", icon: FiTv },
    { to: "/livetv", label: "Live TV", icon: FiRadio },
    { to: "/watchlist", label: "Watchlist", icon: FiBookmark, auth: true },
    ...(isPlatformApp ? [{ to: "/downloads", label: "Downloads", icon: FiDownload }] : []),
    { to: "/search", label: "Search", icon: FiSearch },
    { to: user ? "/watchlist" : "/login", label: user ? "Profile" : "Login", icon: FiUser },
  ];

  return (
    <nav className="bottom-nav" aria-label="Mobile navigation">
      {tabs.map((tab) => {
        if (tab.auth && !user) return null;
        const Icon = tab.icon;
        const active = isActive(tab.to);
        return (
          <Link
            key={tab.label}
            to={tab.to}
            className={active ? "bottom-tab active" : "bottom-tab"}
            aria-current={active ? "page" : undefined}
          >
            <Icon />
            <span>{tab.label}</span>
          </Link>
        );
      })}

      {/* Admin link (only if admin role) */}
      {user?.role === "admin" && (
        <Link
          to="/admin"
          className={isActive("/admin") ? "bottom-tab active" : "bottom-tab"}
          aria-current={isActive("/admin") ? "page" : undefined}
        >
          <FiUser />
          <span>Admin</span>
        </Link>
      )}

      <button
        className="bottom-tab"
        onClick={toggleDataSaver}
        aria-label={dataSaver ? "Disable data saver" : "Enable data saver"}
        title={dataSaver ? "Data saver: On" : "Data saver: Off"}
        style={{ background: "transparent", border: "none" }}
      >
        {dataSaver ? <FiWifiOff /> : <FiWifi />}
        <span>Saver</span>
      </button>

      {/* Mode toggle pill — reuses setMode from useContentMode() */}
      <div className="bottom-mode-toggle">
        <button
          onClick={() => setMode("hollywood")}
          className={mode === "hollywood" ? "active-hollywood" : ""}
          aria-label="Hollywood mode"
          title="Hollywood"
        >
          <span aria-hidden="true">🇺🇸</span>
          <span className="mode-label">Hollywood</span>
        </button>
        <button
          onClick={() => setMode("nollywood")}
          className={mode === "nollywood" ? "active-nollywood" : ""}
          aria-label="Nollywood mode"
          title="Nollywood"
        >
          <span aria-hidden="true">🇳🇬</span>
          <span className="mode-label">Nollywood</span>
        </button>
      </div>
    </nav>
  );
}

export default function BottomNav() {
  const isAppUI = typeof document !== "undefined" && document.documentElement.dataset.app === "true";
  return isAppUI ? <AppPillNav /> : <LegacyBottomNav />;
}