import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import axios from "axios";
import { openExternal } from "../utils/openExternal";
import { isNativeApp } from "../utils/platform";
import { isApp } from "../lib/platform";
import "../styles/update-overlay.css";

const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL ||
  (import.meta.env.DEV
    ? "http://localhost:3001"
    : "https://moviereact-zzye.onrender.com");

let dismissedThisSession = false;
let lastInactiveAt = 0;

export default function UpdateOverlay() {
  const [cfg, setCfg] = useState(null);
  const [visible, setVisible] = useState(false);

  const loadConfig = async () => {
    try {
      const res = await axios.get(
        `${BACKEND_URL}/api/app-config?t=${Date.now()}`
      );
      return res.data?.data || null;
    } catch {
      return null;
    }
  };

  const evaluate = async () => {
    if (dismissedThisSession) return;
    const c = await loadConfig();
    if (!c || !c.latestVersionCode) return;
    if (!c.apkUrl || !c.apkUrl.trim()) return;

    const code = Number(c.latestVersionCode);
    if (!Number.isFinite(code) || code < 1) return;

    let installed = 0;
    if (isNativeApp()) {
      try {
        const { App } = await import("@capacitor/app");
        const info = await App.getInfo();
        const raw = String(info?.build || "").trim();
        const parsed = Number(raw.split(/[^0-9]+/).filter(Boolean).join(""));
        installed = Number.isFinite(parsed) ? parsed : 0;
      } catch {
        installed = 0;
      }
    } else {
      const ua = navigator.userAgent || "";
      if (!ua.includes("Android")) return;
    }

    if (installed >= code) {
      setVisible(false);
      return;
    }

    const notice =
      c.updateNotice ||
      (c.latestVersionName
        ? `Version ${c.latestVersionName} is available`
        : "Update available");

    setCfg({ ...c, notice });
    setVisible(true);
  };

  useEffect(() => {
    let mounted = true;
    const run = async () => {
      if (!mounted) return;
      await evaluate();
    };
    run();

    let foreListener = null;
    if (isNativeApp()) {
      (async () => {
        try {
          const { App } = await import("@capacitor/app");
          foreListener = await App.addListener("appStateChange", ({ isActive }) => {
            if (!isActive) {
              lastInactiveAt = Date.now();
            } else if (Date.now() - lastInactiveAt >= 30000) {
              dismissedThisSession = false;
              run();
            }
          });
        } catch {
          // ignore
        }
      })();
    }

    return () => {
      mounted = false;
      if (foreListener) {
        try { foreListener.remove(); } catch {}
      }
    };
  }, []);

  if (!visible || !cfg) return null;

  const dismiss = () => {
    dismissedThisSession = true;
    setVisible(false);
  };

  const action = () => {
    if (!cfg?.apkUrl) return;
    const url = cfg.apkUrl.startsWith("/")
      ? window.location.origin + cfg.apkUrl
      : cfg.apkUrl;
    if (isNativeApp()) openExternal(url);
    else window.location.href = url;
  };

  const modal = (
    <div
      className="tb-update-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="tb-update-title"
    >
      <div className="tb-update-overlay-backdrop" />
      <div className="tb-update-overlay-card">
        <button
          className="tb-update-overlay-close"
          onClick={dismiss}
          aria-label="Dismiss update notification"
        >
          ×
        </button>
        <h2 id="tb-update-title" className="tb-update-overlay-title">
          Update available
        </h2>
        <p className="tb-update-overlay-text">{cfg.notice}</p>
        <div className="tb-update-overlay-actions">
          <button
            className="tb-update-overlay-btn tb-update-overlay-btn--secondary"
            onClick={dismiss}
          >
            Later
          </button>
          <button
            className="tb-update-overlay-btn tb-update-overlay-btn--primary"
            onClick={action}
          >
            Update now
          </button>
        </div>
      </div>
    </div>
  );

  return isApp ? createPortal(modal, document.body) : modal;
}