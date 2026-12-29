import { useCallback, useEffect, useState } from 'react';
import {
  diffInDays,
  formatDateAR,
  getTodayLocal,
  parseIsoDateLocal,
} from '../utils/cashflow';
import {
  cancelScheduledPaymentAlerts,
  checkExactAlarmPermission,
  checkNotificationPermission,
  getSyncWebPermission,
  isNativePlatform,
  isNotificationsSupported as checkNotificationsSupported,
  requestExactAlarmPermission,
  requestNotificationPermission,
  scheduleNativePaymentAlerts,
  sendImmediateNotification,
  type UnifiedNotificationPermission,
} from '../utils/notifications';

export type NotificationDaysOption = 0 | 1 | 7 | 15 | 30;
export type NotificationPermissionState = UnifiedNotificationPermission;

export const NOTIFICATION_DAYS_STORAGE_KEY = 'mff_notifications_days_v1';
export const NOTIFICATION_LAST_SENT_STORAGE_KEY = 'mff_notifications_last_sent_v1';

const NOTIFICATION_TITLE = 'Próximo cobro - Mi Flujo de Fondos';
const VALID_OPTIONS: NotificationDaysOption[] = [0, 1, 7, 15, 30];

export function isNotificationsSupported(): boolean {
  return checkNotificationsSupported();
}

function getTodayIsoLocal(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function readStoredNotificationDays(): NotificationDaysOption {
  try {
    const raw = window.localStorage.getItem(NOTIFICATION_DAYS_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = Number(raw);
    if (VALID_OPTIONS.includes(parsed as NotificationDaysOption)) {
      return parsed as NotificationDaysOption;
    }
  } catch {
    // Ignore storage read failures.
  }
  return 0;
}

function writeStoredNotificationDays(days: NotificationDaysOption): void {
  try {
    window.localStorage.setItem(NOTIFICATION_DAYS_STORAGE_KEY, String(days));
  } catch {
    // Ignore storage write failures.
  }
}

function readLastSentDate(): string | null {
  try {
    return window.localStorage.getItem(NOTIFICATION_LAST_SENT_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeLastSentDate(isoDate: string): void {
  try {
    window.localStorage.setItem(NOTIFICATION_LAST_SENT_STORAGE_KEY, isoDate);
  } catch {
    // Ignore storage write failures.
  }
}

function computeDaysUntilPayment(nextPaymentDate: string | null): number | null {
  if (!nextPaymentDate) return null;
  const target = parseIsoDateLocal(nextPaymentDate);
  if (!target) return null;
  return diffInDays(getTodayLocal(), target);
}

function buildPaymentNotificationBody(
  nextPaymentDate: string | null,
  daysUntil: number | null,
): string {
  if (nextPaymentDate && daysUntil !== null && daysUntil >= 0) {
    if (daysUntil === 0) return '¡Hoy tenés un cobro!';
    const formattedDate = formatDateAR(nextPaymentDate);
    if (daysUntil === 1) {
      return `Falta 1 día para tu próximo cobro (${formattedDate}).`;
    }
    return `Faltan ${daysUntil} días para tu próximo cobro (${formattedDate}).`;
  }

  return '';
}

export async function sendSystemNotification(
  title: string,
  options: NotificationOptions,
): Promise<
  | { ok: true; method: 'capacitor' | 'serviceWorker' | 'notification' }
  | { ok: false; error: string }
> {
  return sendImmediateNotification(title, options);
}

function buildNotificationOptions(body: string): NotificationOptions {
  return {
    body,
    icon: `${import.meta.env.BASE_URL}icon-192x192.png`,
    tag: 'mff-next-payment',
  };
}

export function usePaymentNotifications(paymentDates: string[]) {
  const [daysBefore, setDaysBeforeState] = useState<NotificationDaysOption>(() =>
    readStoredNotificationDays(),
  );
  const [permission, setPermission] = useState<NotificationPermissionState>(() =>
    getSyncWebPermission(),
  );
  const [scheduleRevision, setScheduleRevision] = useState<number>(0);

  const paymentDatesKey = paymentDates.join('|');

  // Sync permission state asynchronously so Capacitor native permission is reflected accurately.
  useEffect(() => {
    let active = true;
    void checkNotificationPermission().then((current) => {
      if (active) setPermission(current);
    });
    return () => {
      active = false;
    };
  }, []);

  const selectDaysBefore = useCallback(
    async (nextDays: NotificationDaysOption) => {
      setDaysBeforeState(nextDays);
      writeStoredNotificationDays(nextDays);

      if (nextDays === 0) {
        await cancelScheduledPaymentAlerts();
        setScheduleRevision((prev) => prev + 1);
        setPermission(await checkNotificationPermission());
        return;
      }

      if (!isNotificationsSupported()) {
        setPermission('unsupported');
        return;
      }

      const currentPermission = await requestNotificationPermission();
      setPermission(currentPermission);

      if (isNativePlatform() && currentPermission === 'granted') {
        const exactPermission = await checkExactAlarmPermission();
        if (exactPermission !== 'granted' && exactPermission !== 'unsupported') {
          await requestExactAlarmPermission();
        }
        await scheduleNativePaymentAlerts({
          paymentDates: paymentDatesKey ? paymentDatesKey.split('|') : [],
          daysBefore: nextDays,
          title: NOTIFICATION_TITLE,
          formatDateAR,
        });
        setScheduleRevision((prev) => prev + 1);
      }
    },
    [paymentDatesKey],
  );

  const checkAndTriggerNotification = useCallback(async () => {
    const currentPermission = await checkNotificationPermission();
    setPermission(currentPermission);

    if (daysBefore === 0 || currentPermission !== 'granted') {
      if (isNativePlatform()) {
        await cancelScheduledPaymentAlerts();
        setScheduleRevision((prev) => prev + 1);
      }
      return;
    }

    const dates = paymentDatesKey ? paymentDatesKey.split('|') : [];

    if (isNativePlatform()) {
      await scheduleNativePaymentAlerts({
        paymentDates: dates,
        daysBefore,
        title: NOTIFICATION_TITLE,
        formatDateAR,
      });
      setScheduleRevision((prev) => prev + 1);
      return;
    }

    const nextPaymentDate = dates[0] ?? null;
    const daysUntil = computeDaysUntilPayment(nextPaymentDate);
    if (!nextPaymentDate || daysUntil === null || daysUntil < 0 || daysUntil > daysBefore) {
      return;
    }

    const todayIso = getTodayIsoLocal();
    if (readLastSentDate() === todayIso) return;

    const body = buildPaymentNotificationBody(nextPaymentDate, daysUntil);
    if (!body) return;

    const result = await sendSystemNotification(
      NOTIFICATION_TITLE,
      buildNotificationOptions(body),
    );
    if (result.ok) {
      writeLastSentDate(todayIso);
    }
  }, [daysBefore, paymentDatesKey]);

  useEffect(() => {
    void checkAndTriggerNotification();
  }, [checkAndTriggerNotification]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkAndTriggerNotification();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [checkAndTriggerNotification]);

  return {
    daysBefore,
    permission,
    scheduleRevision,
    selectDaysBefore,
  };
}
