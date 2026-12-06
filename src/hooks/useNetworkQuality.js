import { useEffect, useState } from "react";
import { App } from "@capacitor/app";
import { checkConnection } from "../utils/netCheck";

const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL ||
  (import.meta.env.DEV ? "http://localhost:3001" : "https://moviereact-zzye.onrender.com");

const OFFLINE_CHECK_MS = 5000;
const ONLINE_CHECK_MS = 25000;

export default function useNetworkQuality() {
  const [quality, setQuality] = useState(() =>
    typeof navigator !== "undefined" && navigator.onLine ? "online" : "offline"
  );

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    let cancelled = false;
    let checkId = 0;
    let consecutiveFails = 0;
    let timer = null;

    const apply = (state) => {
      if (cancelled) return;
      setQuality((q) => (q === state ? q : state));
    };

    const schedule = () => {
      if (timer) clearTimeout(timer);
      const delay = quality === "online" ? ONLINE_CHECK_MS : OFFLINE_CHECK_MS;
      timer = setTimeout(() => {
        runCheck();
        schedule();
      }, delay);
    };

    const runCheck = async () => {
      const id = ++checkId;
      const result = await checkConnection();

      if (cancelled || id !== checkId) return;

      if (result.state === "online" || result.state === "weak") {
        consecutiveFails = 0;
        apply(result.state);
      } else {
        consecutiveFails += 1;
        if (!navigator.onLine || consecutiveFails >= 2) {
          apply("offline");
        } else {
          apply(result.state);
        }
      }
    };

    const onOnline = () => {
      runCheck();
    };
    const onOffline = () => {
      runCheck();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") runCheck();
    };
    const onFocus = () => {
      runCheck();
    };

    let resumeListener = null;
    if (typeof App !== "undefined" && App.addListener) {
      resumeListener = App.addListener("appStateChange", ({ isActive }) => {
        if (isActive) runCheck();
      });
    }

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);

    runCheck();
    schedule();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      if (resumeListener) {
        try { resumeListener.remove(); } catch {}
      }
    };
  }, [quality]);

  return quality;
}
