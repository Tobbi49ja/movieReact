import { Capacitor, registerPlugin } from "@capacitor/core";

const Immersive = registerPlugin("Immersive");

export async function enterFullscreen() {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await Immersive.enter();
  } catch {}
}

export async function exitFullscreen() {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await Immersive.exit();
  } catch {}
}
