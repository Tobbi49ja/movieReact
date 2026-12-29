import { useEffect, useState } from "react";
import { fetchAppConfig } from "../utils/appConfig";
import { APP_URL } from "../utils/platform";
import "../styles/install-prompt.css";

export default function InstallPrompt() {
  const [visible, setVisible] = useState(false);
  const [appUrl, setAppUrl] = useState("");

  useEffect(() => {
    const docEl = document.documentElement;
    if (docEl.dataset.app === "true") return;
    if (window.innerWidth > 767) return;
    if (!/android/i.test(navigator.userAgent || "")) return;

    let dismissed = false;
    try {
      const dismissedAt = Number(localStorage.getItem("tb_install_dismissed"));
      if (Number.isFinite(dismissedAt) && Date.now() - dismissedAt < 7 * 24 * 60 * 60 * 1000) {
        dismissed = true;
      }
    } catch {}
    if (dismissed) return;

    setVisible(true);
  }, []);

  useEffect(() => {
    fetchAppConfig().then((cfg) => {
      const url = cfg?.apkUrl && cfg.apkUrl.trim() ? cfg.apkUrl : APP_URL;
      setAppUrl(url.startsWith("/") ? window.location.origin + url : url);
    });
  }, []);

  const dismiss = () => {
    try { localStorage.setItem("tb_install_dismissed", String(Date.now())); } catch {}
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div className="install-card" role="dialog" aria-labelledby="install-title">
      <h3 id="install-title">Install TobbiHub</h3>
      <p>Download the Android app for quicker access. If your phone asks, allow installs from your browser.</p>
      <div className="install-actions">
        <button type="button" onClick={dismiss}>Not now</button>
        {appUrl ? (
          <a href={appUrl} download rel="noopener" className="primary" onClick={dismiss}>Install</a>
        ) : (
          <button type="button" className="primary" disabled onClick={dismiss}>Install</button>
        )}
      </div>
    </div>
  );
}
