import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

export type UnifiedNotificationPermission = 'granted' | 'denied' | 'default' | 'unsupported';

const LEGACY_PAYMENT_ALERT_NOTIFICATION_ID = 1001;
const LEGACY_PAYMENT_DAY_NOTIFICATION_ID = 1002;
const TEST_NOTIFICATION_ID = 1099;
const PAYMENT_CHANNEL_ID = 'cashflow-payment-alerts';
const NOTIFICATION_SMALL_ICON = 'ic_stat_cashflow';
const NOTIFICATION_ICON_COLOR = '#10b981';
const MAX_SCHEDULED_PAYMENT_DATES = 30;
const PAYMENT_ALERT_ID_MIN = 200001011;
const PAYMENT_ALERT_ID_MAX = 2147483642;

type PaymentAlertKind = 'advance' | 'day';

let channelCreated = false;
let nativeScheduleQueue: Promise<void> = Promise.resolve();

function runInNativeScheduleQueue<T>(task: () => Promise<T>): Promise<T> {
  const result = nativeScheduleQueue.then(task, task);
  nativeScheduleQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

function buildPaymentNotificationId(isoDate: string, kind: PaymentAlertKind): number | null {
  const compact = isoDate.replace(/-/g, '');
  if (!/^\d{8}$/.test(compact)) return null;
  const numeric = Number(compact) * 10 + (kind === 'advance' ? 1 : 2);
  if (!Number.isInteger(numeric) || numeric < PAYMENT_ALERT_ID_MIN || numeric > PAYMENT_ALERT_ID_MAX) {
    return null;
  }
  return numeric;
}

function isPaymentAlertNotificationId(id: number): boolean {
  if (
    id === LEGACY_PAYMENT_ALERT_NOTIFICATION_ID ||
    id === LEGACY_PAYMENT_DAY_NOTIFICATION_ID
  ) {
    return true;
  }
  return id >= PAYMENT_ALERT_ID_MIN && id <= PAYMENT_ALERT_ID_MAX;
}

async function ensurePaymentNotificationChannel(): Promise<void> {
  if (!isNativePlatform() || channelCreated) return;
  try {
    if (Capacitor.getPlatform() !== 'android') {
      channelCreated = true;
      return;
    }
    await LocalNotifications.createChannel({
      id: PAYMENT_CHANNEL_ID,
      name: 'Próximos cobros',
      description: 'Recordatorios programados de pagos de bonos y ONs',
      importance: 4,
      visibility: 1,
      vibration: true,
    });
    channelCreated = true;
  } catch {
    // Ignore channel creation errors on unsupported platforms/versions.
  }
}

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

export async function checkExactAlarmPermission(): Promise<UnifiedNotificationPermission> {
  if (!isNativePlatform()) return 'unsupported';
  try {
    if (Capacitor.getPlatform() !== 'android') return 'granted';
    const status = await LocalNotifications.checkExactNotificationSetting();
    return mapCapacitorPermission(status.exact_alarm);
  } catch {
    return 'unsupported';
  }
}

export async function requestExactAlarmPermission(): Promise<UnifiedNotificationPermission> {
  if (!isNativePlatform()) return 'unsupported';
  try {
    if (Capacitor.getPlatform() !== 'android') return 'granted';
    const status = await LocalNotifications.changeExactNotificationSetting();
    return mapCapacitorPermission(status.exact_alarm);
  } catch {
    return 'unsupported';
  }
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

      await ensurePaymentNotificationChannel();
      await LocalNotifications.schedule({
        notifications: [
          {
            id: TEST_NOTIFICATION_ID,
            title,
            body: options.body ?? '',
            channelId: PAYMENT_CHANNEL_ID,
            smallIcon: NOTIFICATION_SMALL_ICON,
            iconColor: NOTIFICATION_ICON_COLOR,
            autoCancel: true,
            isExactNotification: false,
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

async function cancelPendingPaymentAlertsInternal(): Promise<void> {
  const idsToCancel = new Set<number>([
    LEGACY_PAYMENT_ALERT_NOTIFICATION_ID,
    LEGACY_PAYMENT_DAY_NOTIFICATION_ID,
  ]);

  try {
    const pending = await LocalNotifications.getPending();
    for (const item of pending.notifications) {
      if (isPaymentAlertNotificationId(item.id)) {
        idsToCancel.add(item.id);
      }
    }
  } catch {
    // Fall back to cancelling legacy IDs if getPending fails.
  }

  if (idsToCancel.size === 0) return;

  try {
    await LocalNotifications.cancel({
      notifications: Array.from(idsToCancel).map((id) => ({ id })),
    });
  } catch {
    // Ignore if notifications were not previously scheduled.
  }
}

export async function cancelScheduledPaymentAlerts(): Promise<void> {
  if (!isNativePlatform()) return;
  await runInNativeScheduleQueue(cancelPendingPaymentAlertsInternal);
}

export async function scheduleNativePaymentAlerts(params: {
  paymentDates: string[];
  daysBefore: number;
  title: string;
  formatDateAR: (iso: string) => string;
}): Promise<
  | { ok: true; scheduledCount: number; exactAlarm: UnifiedNotificationPermission }
  | { ok: false; error: string }
> {
  if (!isNativePlatform()) {
    return { ok: true, scheduledCount: 0, exactAlarm: 'unsupported' };
  }

  return runInNativeScheduleQueue(async () => {
    const { paymentDates, daysBefore, title, formatDateAR } = params;

    await cancelPendingPaymentAlertsInternal();

    if (daysBefore <= 0 || paymentDates.length === 0) {
      return { ok: true, scheduledCount: 0, exactAlarm: await checkExactAlarmPermission() };
    }

    const nowMs = Date.now();
    const uniqueDates = Array.from(
      new Set(
        paymentDates
          .map((d) => d.trim())
          .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)),
      ),
    )
      .sort((a, b) => a.localeCompare(b))
      .slice(0, MAX_SCHEDULED_PAYMENT_DATES);

    const notificationsToSchedule: Array<{
      id: number;
      title: string;
      body: string;
      channelId: string;
      smallIcon: string;
      iconColor: string;
      autoCancel: boolean;
      isExactNotification: boolean;
      schedule: { at: Date; allowWhileIdle: true };
    }> = [];

    const exactAlarm = await checkExactAlarmPermission();
    const useExactAlarm = exactAlarm === 'granted';

    for (const isoDate of uniqueDates) {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
      if (!match) continue;

      const year = Number(match[1]);
      const month = Number(match[2]) - 1;
      const day = Number(match[3]);
      const formattedDate = formatDateAR(isoDate);

      const advanceDate = new Date(year, month, day - daysBefore, 9, 0, 0, 0);
      const advanceId = buildPaymentNotificationId(isoDate, 'advance');
      if (advanceId !== null && advanceDate.getTime() > nowMs) {
        notificationsToSchedule.push({
          id: advanceId,
          title,
          body:
            daysBefore === 1
              ? `Falta 1 día para tu próximo cobro (${formattedDate}).`
              : `Faltan ${daysBefore} días para tu próximo cobro (${formattedDate}).`,
          channelId: PAYMENT_CHANNEL_ID,
          smallIcon: NOTIFICATION_SMALL_ICON,
          iconColor: NOTIFICATION_ICON_COLOR,
          autoCancel: true,
          isExactNotification: useExactAlarm,
          schedule: {
            at: advanceDate,
            allowWhileIdle: true,
          },
        });
      }

      const paymentDayDate = new Date(year, month, day, 9, 0, 0, 0);
      const paymentDayId = buildPaymentNotificationId(isoDate, 'day');
      if (paymentDayId !== null && paymentDayDate.getTime() > nowMs) {
        notificationsToSchedule.push({
          id: paymentDayId,
          title,
          body: `¡Hoy tenés un cobro! (${formattedDate})`,
          channelId: PAYMENT_CHANNEL_ID,
          smallIcon: NOTIFICATION_SMALL_ICON,
          iconColor: NOTIFICATION_ICON_COLOR,
          autoCancel: true,
          isExactNotification: useExactAlarm,
          schedule: {
            at: paymentDayDate,
            allowWhileIdle: true,
          },
        });
      }
    }

    if (notificationsToSchedule.length === 0) {
      return { ok: true, scheduledCount: 0, exactAlarm };
    }

    try {
      const status = await LocalNotifications.checkPermissions();
      if (status.display !== 'granted') {
        return {
          ok: false,
          error: `Permiso de notificaciones no concedido (estado: ${status.display}).`,
        };
      }

      await ensurePaymentNotificationChannel();
      await LocalNotifications.schedule({
        notifications: notificationsToSchedule,
      });
      return { ok: true, scheduledCount: notificationsToSchedule.length, exactAlarm };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, error: message };
    }
  });
}

export interface NotificationDiagnostics {
  isNative: boolean;
  pendingCount: number;
  nextScheduledAt: string | null;
  exactAlarm: UnifiedNotificationPermission;
}

function parseScheduleTimestamp(raw: unknown): number | null {
  if (raw instanceof Date) {
    const ms = raw.getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw;
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const ms = Date.parse(raw);
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
}

export async function getNotificationDiagnostics(): Promise<NotificationDiagnostics> {
  if (!isNativePlatform()) {
    return {
      isNative: false,
      pendingCount: 0,
      nextScheduledAt: null,
      exactAlarm: 'unsupported',
    };
  }

  const exactAlarm = await checkExactAlarmPermission();
  let pendingCount = 0;
  let nextScheduledMs: number | null = null;
  let earliestAnyMs: number | null = null;
  const nowMs = Date.now();

  try {
    const pending = await LocalNotifications.getPending();
    pendingCount = pending.notifications.length;
    for (const item of pending.notifications) {
      const ms = parseScheduleTimestamp(item.schedule?.at);
      if (ms === null) continue;
      if (earliestAnyMs === null || ms < earliestAnyMs) {
        earliestAnyMs = ms;
      }
      if (ms >= nowMs && (nextScheduledMs === null || ms < nextScheduledMs)) {
        nextScheduledMs = ms;
      }
    }
  } catch {
    pendingCount = 0;
  }

  const chosenMs = nextScheduledMs ?? earliestAnyMs;
  return {
    isNative: true,
    pendingCount,
    nextScheduledAt: chosenMs !== null ? new Date(chosenMs).toISOString() : null,
    exactAlarm,
  };
}

export async function scheduleTestNotificationIn15Seconds(): Promise<
  | { ok: true; scheduledAt: string; exactAlarm: UnifiedNotificationPermission }
  | { ok: false; error: string }
> {
  if (!isNativePlatform()) {
    return {
      ok: false,
      error: 'Esta prueba usa alarmas nativas y solo funciona en Android/iOS.',
    };
  }

  let permission = await checkNotificationPermission();
  if (permission === 'default') {
    permission = await requestNotificationPermission();
  }
  if (permission !== 'granted') {
    return {
      ok: false,
      error: `Permiso de notificaciones no concedido (estado: ${permission}).`,
    };
  }

  await ensurePaymentNotificationChannel();
  const exactAlarm = await checkExactAlarmPermission();
  const targetDate = new Date(Date.now() + 15_000);

  try {
    await runInNativeScheduleQueue(async () => {
      await LocalNotifications.schedule({
        notifications: [
          {
            id: TEST_NOTIFICATION_ID,
            title: 'Prueba - Cashflow',
            body: 'Notificación de prueba programada hace 15 segundos.',
            channelId: PAYMENT_CHANNEL_ID,
            smallIcon: NOTIFICATION_SMALL_ICON,
            iconColor: NOTIFICATION_ICON_COLOR,
            autoCancel: true,
            isExactNotification: exactAlarm === 'granted',
            schedule: {
              at: targetDate,
              allowWhileIdle: true,
            },
          },
        ],
      });
    });

    return {
      ok: true,
      scheduledAt: targetDate.toISOString(),
      exactAlarm,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: message };
  }
}
