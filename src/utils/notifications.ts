import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

export type UnifiedNotificationPermission = 'granted' | 'denied' | 'default' | 'unsupported';

const PAYMENT_ALERT_NOTIFICATION_ID = 1001;
const PAYMENT_DAY_NOTIFICATION_ID = 1002;
const TEST_NOTIFICATION_ID = 1099;

export function isNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isNotificationsSupported(): boolean {
  if (isNativePlatform()) return true;
  return typeof window !== 'undefined' && 'Notification' in window;
}

function mapCapacitorPermission(display: string): UnifiedNotificationPermission {
  if (display === 'granted') return 'granted';
  if (display === 'denied') return 'denied';
  return 'default';
}

export function getSyncWebPermission(): UnifiedNotificationPermission {
  if (isNativePlatform()) return 'default';
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function checkNotificationPermission(): Promise<UnifiedNotificationPermission> {
  if (isNativePlatform()) {
    try {
      const status = await LocalNotifications.checkPermissions();
      return mapCapacitorPermission(status.display);
    } catch {
      return 'default';
    }
  }

  return getSyncWebPermission();
}

export async function requestNotificationPermission(): Promise<UnifiedNotificationPermission> {
  if (isNativePlatform()) {
    try {
      const status = await LocalNotifications.requestPermissions();
      return mapCapacitorPermission(status.display);
    } catch {
      return 'denied';
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }

  let current: NotificationPermission = Notification.permission;
  if (current === 'default') {
    try {
      current = await Notification.requestPermission();
    } catch {
      current = Notification.permission;
    }
  }
  return current;
}

export async function sendImmediateNotification(
  title: string,
  options: NotificationOptions,
): Promise<
  | { ok: true; method: 'capacitor' | 'serviceWorker' | 'notification' }
  | { ok: false; error: string }
> {
  if (isNativePlatform()) {
    try {
      const status = await LocalNotifications.checkPermissions();
      if (status.display !== 'granted') {
        return {
          ok: false,
          error: `Permiso de notificaciones no concedido (estado: ${status.display}).`,
        };
      }

      await LocalNotifications.schedule({
        notifications: [
          {
            id: TEST_NOTIFICATION_ID,
            title,
            body: options.body ?? '',
            schedule: {
              at: new Date(Date.now() + 1000),
              allowWhileIdle: true,
            },
          },
        ],
      });
      return { ok: true, method: 'capacitor' };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, error: message };
    }
  }

  if (!isNotificationsSupported()) {
    return { ok: false, error: 'Este navegador no soporta notificaciones.' };
  }

  if (Notification.permission !== 'granted') {
    return {
      ok: false,
      error: `Permiso de notificaciones no concedido (estado: ${Notification.permission}).`,
    };
  }

  if ('serviceWorker' in navigator) {
    try {
      const baseUrl = import.meta.env.BASE_URL;
      let reg = await navigator.serviceWorker.getRegistration(baseUrl);
      if (!reg) {
        reg = await navigator.serviceWorker.register(`${baseUrl}sw.js`, {
          scope: baseUrl,
        });
      }
      const readyReg = await navigator.serviceWorker.ready;
      await readyReg.showNotification(title, options);
      return { ok: true, method: 'serviceWorker' };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, error: message };
    }
  }

  try {
    new Notification(title, options);
    return { ok: true, method: 'notification' };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: message };
  }
}

export async function cancelScheduledPaymentAlerts(): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    await LocalNotifications.cancel({
      notifications: [
        { id: PAYMENT_ALERT_NOTIFICATION_ID },
        { id: PAYMENT_DAY_NOTIFICATION_ID },
      ],
    });
  } catch {
    // Ignore if notifications were not previously scheduled.
  }
}

export async function scheduleNativePaymentAlerts(params: {
  nextPaymentDate: string | null;
  daysBefore: number;
  title: string;
  formatDateAR: (iso: string) => string;
}): Promise<{ ok: true; scheduledCount: number } | { ok: false; error: string }> {
  if (!isNativePlatform()) {
    return { ok: true, scheduledCount: 0 };
  }

  await cancelScheduledPaymentAlerts();

  const { nextPaymentDate, daysBefore, title, formatDateAR } = params;
  if (!nextPaymentDate || daysBefore <= 0) {
    return { ok: true, scheduledCount: 0 };
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(nextPaymentDate.trim());
  if (!match) {
    return { ok: true, scheduledCount: 0 };
  }

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const nowMs = Date.now();
  const formattedDate = formatDateAR(nextPaymentDate);

  const notificationsToSchedule: Array<{
    id: number;
    title: string;
    body: string;
    schedule: { at: Date; allowWhileIdle: true };
  }> = [];

  const advanceDate = new Date(year, month, day - daysBefore, 9, 0, 0, 0);
  if (advanceDate.getTime() > nowMs) {
    notificationsToSchedule.push({
      id: PAYMENT_ALERT_NOTIFICATION_ID,
      title,
      body:
        daysBefore === 1
          ? `Falta 1 día para tu próximo cobro (${formattedDate}).`
          : `Faltan ${daysBefore} días para tu próximo cobro (${formattedDate}).`,
      schedule: {
        at: advanceDate,
        allowWhileIdle: true,
      },
    });
  }

  const paymentDayDate = new Date(year, month, day, 9, 0, 0, 0);
  if (paymentDayDate.getTime() > nowMs) {
    notificationsToSchedule.push({
      id: PAYMENT_DAY_NOTIFICATION_ID,
      title,
      body: `¡Hoy tenés un cobro! (${formattedDate})`,
      schedule: {
        at: paymentDayDate,
        allowWhileIdle: true,
      },
    });
  }

  if (notificationsToSchedule.length === 0) {
    return { ok: true, scheduledCount: 0 };
  }

  try {
    const status = await LocalNotifications.checkPermissions();
    if (status.display !== 'granted') {
      return {
        ok: false,
        error: `Permiso de notificaciones no concedido (estado: ${status.display}).`,
      };
    }

    await LocalNotifications.schedule({
      notifications: notificationsToSchedule,
    });
    return { ok: true, scheduledCount: notificationsToSchedule.length };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: message };
  }
}
