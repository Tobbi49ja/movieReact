let audio = null;

export function playWeak() {
  try {
    if (typeof document === "undefined") return;
    if (document.documentElement.dataset.app !== "true") return;
    if (document.visibilityState !== "visible") return;

    if (!audio) {
      audio = new Audio("/sounds/tb_weak.wav");
      audio.volume = 0.5;
    }
    try {
      audio.currentTime = 0;
    } catch {}
    audio.play().catch(() => {});

    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(60);
      }
    } catch {}
  } catch {
    // never throw
  }
}