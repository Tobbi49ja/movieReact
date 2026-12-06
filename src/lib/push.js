import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { ensureChannels } from './notify';

const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL ||
  (import.meta.env.DEV
    ? 'http://localhost:3001'
    : 'https://moviereact-zzye.onrender.com');

let started = false;

export function initPush() {
  if (started) return;
  if (!Capacitor.isNativePlatform()) return;
  started = true;

  (async () => {
    try {
      try {
        await PushNotifications.createChannel({
          id: 'tb_announcements_v2',
          name: 'Announcements',
          importance: 5,
          visibility: 1,
          vibration: true,
          sound: 'tb_announce.wav',
        });
      } catch {
        // channel may already exist — ignore
      }

      ensureChannels();

      let perm = await PushNotifications.checkPermissions();
      if (perm.receive === 'prompt') {
        perm = await PushNotifications.requestPermissions();
      }
      if (perm.receive !== 'granted') return;

      await PushNotifications.addListener('registration', (token) => {
        const value = token?.value;
        if (!value) return;
        try {
          localStorage.setItem('tb_push_token', value);
        } catch {
          // ignore
        }
        try {
          fetch(`${BACKEND_URL}/api/devices/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: value }),
          }).catch(() => {});
        } catch {
          // ignore
        }
      });

      await PushNotifications.addListener('registrationError', (err) => {
        console.warn('[push] registration error:', err);
      });

      await PushNotifications.addListener(
        'pushNotificationActionPerformed',
        (action) => {
          const link = action?.notification?.data?.link;
          if (typeof link === 'string' && link.startsWith('/')) {
            window.location.assign(link);
          }
        }
      );

      await PushNotifications.addListener(
        'pushNotificationReceived',
        () => {
          // Foreground receipt: no global unread-dot helper exists — skip.
        }
      );

      await PushNotifications.register();
    } catch (err) {
      console.warn('[push] init failed:', err?.message || err);
    }
  })();
}