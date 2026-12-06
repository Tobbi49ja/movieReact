import { isApp } from "./platform";
import { LocalNotifications } from "@capacitor/local-notifications";

let channelsReady = false;

export async function initNotifications() {
  if (!isApp) return;
  try {
    await LocalNotifications.requestPermissions();
  } catch (err) {
    console.warn("Notification permission request failed", err);
  }
  try {
    await LocalNotifications.createChannel({
      id: "downloads",
      name: "Downloads",
      importance: 4,
      sound: "default",
      vibration: true,
    });
  } catch (err) {
    console.warn("Downloads channel creation failed", err);
  }
  try {
    await LocalNotifications.createChannel({
      id: "announcements",
      name: "Announcements",
      importance: 4,
      sound: "default",
      vibration: true,
    });
  } catch (err) {
    console.warn("Announcements channel creation failed", err);
  }
}

export async function ensureChannels() {
  if (!isApp) return;
  if (channelsReady) return;
  channelsReady = true;
  try {
    await LocalNotifications.createChannel({
      id: "tb_downloads_v1",
      name: "Downloads",
      importance: 4,
      visibility: 1,
      vibration: true,
      sound: "tb_done.wav",
    });
  } catch (err) {
    console.warn("Downloads channel creation failed", err);
  }
}

export async function notifyDownloadDone(title) {
  if (!isApp) return;
  try {
    try {
      const perm = await LocalNotifications.requestPermissions();
      if (perm?.display !== "granted") return;
    } catch {
      // ignore permission errors
    }
    await LocalNotifications.schedule({
      notifications: [
        {
          id: Math.floor(Math.random() * 2147483647),
          title: "Download complete",
          body: title,
          channelId: "tb_downloads_v1",
          at: new Date(Date.now() + 1000),
        },
      ],
    });
  } catch (err) {
    console.warn("Download notification failed", err);
  }
}