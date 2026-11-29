import { useEffect, useState } from "react";

const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL ||
  (import.meta.env.DEV ? "http://localhost:3001" : "https://moviereact-zzye.onrender.com");

export default function useNetworkQuality() {
  const [quality, setQuality] = useState(() =>
    typeof navigator !== "undefined" && navigator.onLine ? "online" : "offline"
  );

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    let cancelled = false;
    let badCount = 0;
    let goodCount = 0;
    let pingFailures = 0;
    let pingRttBad = 0;
    let timer = null;

    const classifySample = (rtt, failed, conn) => {
      if (!navigator.onLine || failed) return "bad";
      const effectiveType = conn?.effectiveType;
      if (effectiveType === "slow-2g" || effectiveType === "2g") return "weak";
      if (typeof conn?.downlink === "number" && conn.downlink < 0.4) return "weak";
      if (typeof conn?.rtt === "number" && conn.rtt > 1500) return "weak";
      if (rtt !== null && rtt > 2500) return "weak";
      return "good";
    };

    const apply = (sample) => {
      if (cancelled) return;
      if (sample === "bad") {
        badCount += 1;
        goodCount = 0;
        pingFailures += 1;
        if (pingFailures >= 2) {
          setQuality("offline");
          return;
        }
        if (badCount >= 2) setQuality((q) => (q === "online" ? "weak" : q));
      } else if (sample === "weak") {
        badCount += 1;
        goodCount = 0;
        if (badCount >= 2) setQuality("weak");
      } else {
        goodCount += 1;
        badCount = 0;
        pingFailures = 0;
        pingRttBad = 0;
        if (goodCount >= 2) setQuality("online");
      }
    };

    const ping = async () => {
      if (document.visibilityState !== "visible") return;
      if (!navigator.onLine) {
        apply("bad");
        return;
      }
      const ctrl = new AbortController();
      const timer2 = setTimeout(() => ctrl.abort(), 6000);
      const started = performance.now();
      try {
        const res = await fetch(`${BACKEND_URL}/api/ping?t=${Date.now()}`, {
          cache: "no-store",
          signal: ctrl.signal,
        });
        clearTimeout(timer2);
        const rtt = performance.now() - started;
        if (res.status === 204 || res.ok) {
          if (rtt > 2500) {
            pingRttBad += 1;
            if (pingRttBad >= 2) apply("weak");
            else apply("good");
          } else {
            pingRttBad = 0;
            apply(classifySample(rtt, false, navigator.connection));
          }
        } else {
          apply("bad");
        }
      } catch {
        clearTimeout(timer2);
        apply("bad");
      }
    };

    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        ping();
        schedule();
      }, 20000);
    };

    const onOnline = () => {
      ping();
    };
    const onOffline = () => {
      apply("bad");
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") ping();
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisibility);

    ping();
    schedule();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // sync navigator.connection changes
  useEffect(() => {
    const conn = navigator?.connection;
    if (!conn) return undefined;
    const handler = () => {
      const t = conn.effectiveType;
      if (t === "slow-2g" || t === "2g" || conn.downlink < 0.4 || conn.rtt > 1500) {
        // require hysteresis handled by ping loop; just nudge
      }
    };
    conn.addEventListener("change", handler);
    return () => conn.removeEventListener("change", handler);
  }, []);

  return quality;
}