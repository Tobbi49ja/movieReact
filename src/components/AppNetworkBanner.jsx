import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { isApp } from "../lib/platform";
import { playWeak } from "../lib/sounds";
import useNetworkQuality from "../hooks/useNetworkQuality";
import "../styles/app-network.css";

const HIDE_KEY = "tb_weak_banner_hidden_until";

export default function AppNetworkBanner() {
  if (!isApp) return null;
  const quality = useNetworkQuality();
  const navigate = useNavigate();
  const [hiddenWeakUntil, setHiddenWeakUntil] = useState(() => {
    try { return Number(sessionStorage.getItem(HIDE_KEY) || 0); } catch { return 0; }
  });
  const [showBackOnline, setShowBackOnline] = useState(false);
  const [prev, setPrev] = useState(quality);
  const prevQualityRef = useRef(quality);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const prevQ = prevQualityRef.current;
    prevQualityRef.current = quality;
    if (prevQ === quality) return;
    if (quality === "offline" || quality === "server" || quality === "weak") {
      playWeak();
    }
    if (quality === "online") {
      setShowBackOnline(true);
      const t = setTimeout(() => {
        setShowBackOnline(false);
        setDismissed(false);
        try { sessionStorage.removeItem(HIDE_KEY); } catch {}
        setHiddenWeakUntil(0);
      }, 2500);
      return () => clearTimeout(t);
    }
  }, [quality]);

  useEffect(() => {
    setPrev(quality);
  }, [quality]);

  if (quality === "offline") {
    return (
      <div className="app-net app-net--offline">
        <span>You're offline. Downloads and Settings still work.</span>
        <button type="button" onClick={() => navigate("/downloads")}>Open Downloads</button>
      </div>
    );
  }

  if (quality === "server") {
    return (
      <div className="app-net app-net--server">
        <span>Having trouble reaching Tobbihub. Retrying...</span>
      </div>
    );
  }

  const weakHidden = hiddenWeakUntil && Date.now() < hiddenWeakUntil;
  if (quality === "weak" && !weakHidden && !dismissed) {
    return (
      <div className="app-net app-net--weak">
        <span>Weak connection. Videos may buffer.</span>
        <button type="button" onClick={() => {
          const until = Date.now() + 10 * 60 * 1000;
          try { sessionStorage.setItem(HIDE_KEY, String(until)); } catch {}
          setHiddenWeakUntil(until);
          setDismissed(true);
        }}>Hide</button>
      </div>
    );
  }

  if (showBackOnline) {
    return <div className="app-net app-net--online">Back online</div>;
  }

  return null;
}
