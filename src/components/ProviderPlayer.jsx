import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { useState, useEffect, useRef } from "react";
import { getPlayerSandbox } from "../lib/platform";

const forceSandbox = () => {
  try {
    return new URLSearchParams(window.location.search).get("sandbox") === "1";
  } catch {
    return false;
  }
};

const baseStyle = {
  position: "absolute",
  inset: 0,
  width: "100%",
  height: "100%",
  border: "none",
};

const injectAdGuard = (iframe) => {
  try {
    iframe.contentDocument?.head?.insertAdjacentHTML("beforeend", `
      <style>
        .ad, .ads, [class*="ad-"], [class*="popup"], 
        [id*="banner"], .overlay, [class*="overlay"]:not(video),
        iframe[src*="ads"], iframe[src*="doubleclick"] {
          display: none !important;
          visibility: hidden !important;
        }
      </style>
    `);
  } catch { /* Cross-origin iframes will throw — ignore silently */ }
};

export default function ProviderPlayer({
  src,
  title,
  onLoad,
  sandbox = false,
  iframeRef,
  style,
  reloadKey = 0,
}) {
  const [iframeKey, setIframeKey] = useState(0);
  const mountedRef = useRef(false);
  const wasActiveRef = useRef(true);
  const wasHiddenRef = useRef(false);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    mountedRef.current = true;
    wasActiveRef.current = true;
    wasHiddenRef.current = false;

    const sub = App.addListener("appStateChange", (state) => {
      if (state.isActive && mountedRef.current && !wasActiveRef.current) {
        setIframeKey((k) => k + 1);
      }
      wasActiveRef.current = state.isActive;
    });

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        wasHiddenRef.current = true;
        return;
      }
      if (
        document.visibilityState === "visible" &&
        mountedRef.current &&
        wasHiddenRef.current
      ) {
        setIframeKey((k) => k + 1);
        wasHiddenRef.current = false;
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      mountedRef.current = false;
      Promise.resolve(sub).then((h) => h.remove());
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const handleLoad = () => {
    if (iframeRef?.current) injectAdGuard(iframeRef.current);
    if (onLoad) onLoad();
  };

  return (
    <iframe
      key={`${iframeKey}-${reloadKey}`}
      ref={iframeRef}
      src={src}
      title={title}
      onLoad={handleLoad}
      allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
      allowFullScreen
      style={{ ...baseStyle, ...style }}
      {...(Capacitor.isNativePlatform()
        ? {}
        : sandbox || forceSandbox()
          ? { sandbox: getPlayerSandbox() }
          : {})}
    />
  );
}
