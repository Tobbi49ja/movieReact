import * as Dialog from "@radix-ui/react-dialog";
import { Link, NavLink } from "react-router-dom";
import { useEffect, useState } from "react";
import {
  FiBell,
  FiBookmark,
  FiDownload,
  FiSettings,
  FiUser,
  FiLogOut,
  FiWifi,
  FiWifiOff,
  FiCoffee,
  FiMail,
  FiFileText,
  FiHelpCircle,
  FiClock,
  FiChevronDown,
} from "react-icons/fi";
import { useContentMode } from "../context/ContentModeContext";
import { useDataSaver } from "../utils/dataSaver";
import { useAuth } from "../context/AuthContext";
import useNotifications from "../hooks/useNotifications";
import useDownloads from "../hooks/useDownloads";
import { isNativeApp, APP_URL } from "../utils/platform";
import { fetchAppConfig } from "../utils/appConfig";
import { App } from "@capacitor/app";
import { isApp } from "../lib/platform";

const forced = (() => {
  const v = import.meta.env.VITE_FORCE_LATEST;
  if (!v) return null;
  const [name, code] = String(v).split(":");
  return { name, code: Number(code) };
})();

export default function AppMoreSheet({ open, onOpenChange }) {
  const { mode, setMode } = useContentMode();
  const { enabled: dataSaver, toggle: toggleDataSaver } = useDataSaver();
  const { user, logout } = useAuth();
  const { items, unreadReplyCount } = useNotifications();
  const downloads = useDownloads();
  const unreadCount = items.filter((item) => item.unread).length;
  const activeDownloadCount = downloads.filter(
    (download) => download.status === "downloading" || download.status === "queued"
  ).length;
  const [cfg, setCfg] = useState(null);
  const [version, setVersion] = useState("");
  const [latestVersion, setLatestVersion] = useState("");
  const [latestVersionCode, setLatestVersionCode] = useState(0);
  const [installedCode, setInstalledCode] = useState(0);
  const [showUpdateConfirm, setShowUpdateConfirm] = useState(false);
  const [openSection, setOpenSection] = useState(null);

  const toggleSection = (key) => {
    setOpenSection((prev) => (prev === key ? null : key));
  };

  useEffect(() => {
    let mounted = true;
    fetchAppConfig().then((c) => {
      if (mounted) {
        setCfg(c || {});
        if (c) {
          setLatestVersion(forced ? forced.name : c.latestVersionName || "");
          setLatestVersionCode(forced ? forced.code : Number(c.latestVersionCode) || 0);
        }
      }
    });
    if (isApp) {
      (async () => {
        try {
          const info = await App.getInfo();
          if (mounted) {
            setVersion(info?.version || "");
            const raw = String(info?.build || info?.version || "").trim();
            const parsed = Number(raw.split(/[^0-9]+/).filter(Boolean).join(""));
            setInstalledCode(Number.isFinite(parsed) ? parsed : 0);
          }
        } catch {
          if (mounted) {
            setVersion("");
            setInstalledCode(0);
          }
        }
      })();
    }
    return () => {
      mounted = false;
    };
  }, []);

  const openCoffee = async () => {
    const url = cfg?.coffeeUrl;
    if (!url) return;
    if (isNativeApp()) {
      try {
        const { Browser } = await import("@capacitor/browser");
        await Browser.open({ url });
        return;
      } catch {
        window.open(url, "_blank", "noopener,noreferrer");
        return;
      }
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const updateAvailable =
    latestVersionCode > 0 && installedCode > 0
      ? latestVersionCode > installedCode
      : Boolean(latestVersion && version && latestVersion !== version);

  const handleUpdateTap = () => {
    setShowUpdateConfirm(true);
  };

  const handleUpdateConfirmYes = async () => {
    setShowUpdateConfirm(false);
    onOpenChange(false);
    const url = cfg?.apkUrl && cfg.apkUrl.trim() ? cfg.apkUrl : APP_URL;
    if (isNativeApp()) {
      try {
        const { Browser } = await import("@capacitor/browser");
        await Browser.open({ url });
        return;
      } catch {
        window.open(url, "_blank", "noopener,noreferrer");
      }
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleUpdateConfirmNo = () => {
    setShowUpdateConfirm(false);
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="app-sheet__overlay" />
        <Dialog.Content className="app-sheet" aria-describedby={undefined}>
          <Dialog.Title
            style={{
              position: "absolute",
              width: "1px",
              height: "1px",
              overflow: "hidden",
              clip: "rect(0 0 0 0)",
            }}
          >
            More
          </Dialog.Title>

          <div className="app-sheet__grabber" />

          {/* Library */}
          <section className="app-sheet__card">
            {user?.role === "admin" ? (
              <Link
                to="/admin"
                className="app-sheet__row"
                onClick={() => onOpenChange(false)}
              >
                <FiUser />
                <span>Admin</span>
              </Link>
            ) : user ? (
              <button
                type="button"
                className="app-sheet__row"
                onClick={() => {
                  logout();
                  onOpenChange(false);
                }}
              >
                <FiLogOut />
                <span>Logout</span>
              </button>
            ) : (
              <Link
                to="/login"
                className="app-sheet__row"
                onClick={() => onOpenChange(false)}
              >
                <FiUser />
                <span>Login</span>
              </Link>
            )}
            <NavLink
              to="/watchlist"
              className="app-sheet__row"
              onClick={() => onOpenChange(false)}
            >
              <FiBookmark />
              <span>Watchlist</span>
            </NavLink>
            <NavLink
              to="/downloads"
              className="app-sheet__row"
              onClick={() => onOpenChange(false)}
            >
              <FiDownload />
              <span>Downloads</span>
              {activeDownloadCount > 0 && (
                <span className="app-badge">{activeDownloadCount > 9 ? "9+" : activeDownloadCount}</span>
              )}
            </NavLink>
            <NavLink
              to="/history"
              className="app-sheet__row"
              onClick={() => onOpenChange(false)}
            >
              <FiClock />
              <span>Watch history</span>
            </NavLink>
          </section>

          {/* Alerts */}
          <section className="app-sheet__card">
            <NavLink
              to="/notifications"
              className="app-sheet__row"
              onClick={() => onOpenChange(false)}
            >
              <FiBell />
              <span>Notifications</span>
              {(unreadCount > 0 || unreadReplyCount > 0) && (
                <span className="app-badge">{(unreadCount + unreadReplyCount) > 9 ? "9+" : unreadCount + unreadReplyCount}</span>
              )}
            </NavLink>
          </section>

          {/* Preferences */}
          <section className="app-sheet__card">
            <div className="app-sheet__accordion-section">
              <button
                type="button"
                className="app-sheet__accordion-header"
                onClick={() => setOpenSection(openSection === "playback" ? null : "playback")}
                aria-expanded={openSection === "playback"}
              >
                <span>Playback & data</span>
                <FiChevronDown className="app-sheet__accordion-chevron" />
              </button>
              {openSection === "playback" && (
                <div className="acc-body">
                  <div className="app-sheet__modes">
                    <button
                      type="button"
                      className={`mode-hollywood ${mode === "hollywood" ? "is-active" : ""}`}
                      onClick={() => setMode("hollywood")}
                    >
                      Hollywood
                    </button>
                    <button
                      type="button"
                      className={`mode-nollywood ${mode === "nollywood" ? "is-active" : ""}`}
                      onClick={() => setMode("nollywood")}
                    >
                      Nollywood
                    </button>
                  </div>
                  <button
                    type="button"
                    className="app-sheet__row"
                    role="switch"
                    aria-checked={dataSaver}
                    onClick={toggleDataSaver}
                  >
                    {dataSaver ? <FiWifiOff /> : <FiWifi />}
                    <span>Data Saver</span>
                    <span className={dataSaver ? "app-switch is-on" : "app-switch"} />
                  </button>
                </div>
              )}
            </div>

            <NavLink
              to="/settings"
              className="app-sheet__row"
              onClick={() => onOpenChange(false)}
            >
              <FiSettings />
              <span>Settings</span>
            </NavLink>
          </section>

          {/* Support & About */}
          <section className="app-sheet__card">
            <div className="app-sheet__accordion-section">
              <button
                type="button"
                className="app-sheet__accordion-header"
                onClick={() => setOpenSection(openSection === "support" ? null : "support")}
                aria-expanded={openSection === "support"}
              >
                <span>Support & About</span>
                <FiChevronDown className="app-sheet__accordion-chevron" />
              </button>
              {openSection === "support" && (
                <div className="acc-body">
                  <div className="app-sheet__section">
                    <NavLink
                      to="/faq"
                      className="app-sheet__row"
                      onClick={() => onOpenChange(false)}
                    >
                      <FiHelpCircle />
                      <span>FAQ</span>
                    </NavLink>
                    <NavLink
                      to="/support"
                      className="app-sheet__row"
                      onClick={() => onOpenChange(false)}
                    >
                      <FiHelpCircle />
                      <span>Help &amp; complaints</span>
                    </NavLink>
                    <NavLink
                      to="/terms"
                      className="app-sheet__row"
                      onClick={() => onOpenChange(false)}
                    >
                      <FiFileText />
                      <span>Terms of Use</span>
                    </NavLink>
                    <NavLink
                      to="/privacy"
                      className="app-sheet__row"
                      onClick={() => onOpenChange(false)}
                    >
                      <FiFileText />
                      <span>Privacy Policy</span>
                    </NavLink>
                    <NavLink
                      to="/copyright"
                      className="app-sheet__row"
                      onClick={() => onOpenChange(false)}
                    >
                      <FiFileText />
                      <span>Copyright &amp; takedown</span>
                    </NavLink>
                    {cfg?.contactEmail && (
                      <button
                        type="button"
                        className="app-sheet__row"
                        onClick={() => {
                          window.location.href = `mailto:${cfg.contactEmail}`;
                          onOpenChange(false);
                        }}
                      >
                        <FiMail />
                        <span>Contact {cfg.contactEmail}</span>
                      </button>
                    )}
                    {cfg?.coffeeUrl && (
                      <button type="button" className="app-sheet__row" onClick={openCoffee}>
                        <FiCoffee />
                        <span>Buy me a coffee</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>

          {isNativeApp() && (
            <button
              type="button"
              className="app-sheet__footer"
              onClick={updateAvailable ? handleUpdateTap : undefined}
              style={{
                display: "block",
                width: "100%",
                marginTop: 12,
                padding: "8px 0",
                background: "transparent",
                border: "none",
                color: "rgba(255,255,255,0.55)",
                fontSize: 12,
                textAlign: "center",
                cursor: updateAvailable ? "pointer" : "default",
              }}
            >
              {updateAvailable
                ? `Update available • v${latestVersion}`
                : `Up to date • v${version || "—"}`}
            </button>
          )}

        {showUpdateConfirm && (
          <div
            className="app-sheet__confirm-overlay"
            onClick={handleUpdateConfirmNo}
          >
            <div
              className="app-sheet__confirm-panel"
              onClick={(e) => e.stopPropagation()}
            >
              <p>Open the Tobbihub website to download the latest version?</p>
              <div className="app-sheet__confirm-actions">
                <button
                  type="button"
                  className="app-sheet__confirm-btn"
                  onClick={handleUpdateConfirmNo}
                >
                  No
                </button>
                <button
                  type="button"
                  className="app-sheet__confirm-btn app-sheet__confirm-btn--primary"
                  onClick={handleUpdateConfirmYes}
                >
                  Yes
                </button>
              </div>
            </div>
          </div>
        )}
      </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
