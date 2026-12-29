import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, BellRing, Check, RefreshCw } from 'lucide-react';
import type {
  NotificationDaysOption,
  NotificationPermissionState,
} from '../hooks/usePaymentNotifications';
import type { AppTheme } from '../hooks/useTheme';
import {
  getNotificationDiagnostics,
  scheduleTestNotificationIn15Seconds,
  type NotificationDiagnostics,
  type UnifiedNotificationPermission,
} from '../utils/notifications';

interface ThemeOption {
  id: AppTheme;
  label: string;
  canvas: string;
  surface: string;
  border: string;
  textBar: string;
}

const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'light',
    label: 'Claro',
    canvas: '#ffffff',
    surface: '#f3f5f8',
    border: '#c3cdd9',
    textBar: '#334155',
  },
  {
    id: 'dark',
    label: 'Oscuro',
    canvas: '#0b0e14',
    surface: '#121721',
    border: '#2d384c',
    textBar: '#a1b0c4',
  },
  {
    id: 'amoled',
    label: 'AMOLED',
    canvas: '#000000',
    surface: '#111111',
    border: '#363636',
    textBar: '#a3a3a3',
  },
  {
    id: 'gray',
    label: 'Gris',
    canvas: '#23272e',
    surface: '#2c313a',
    border: '#505a6b',
    textBar: '#c3ccd9',
  },
];

interface NotificationOption {
  value: NotificationDaysOption;
  label: string;
  fullWidthOnRow?: boolean;
}

const NOTIFICATION_OPTIONS: NotificationOption[] = [
  { value: 0, label: 'Desactivadas', fullWidthOnRow: true },
  { value: 1, label: '1 día antes' },
  { value: 7, label: '7 días antes' },
  { value: 15, label: '15 días antes' },
  { value: 30, label: '30 días antes' },
];

function formatExactAlarmLabel(state: UnifiedNotificationPermission): string {
  switch (state) {
    case 'granted':
      return 'Concedido (exactas)';
    case 'denied':
      return 'Denegado (inexactas)';
    case 'default':
      return 'Sin definir';
    case 'unsupported':
      return 'No disponible (web)';
  }
}

function formatScheduledDateTime(iso: string | null): string {
  if (!iso) return 'Ninguna';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Inválida';
  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

interface SettingsPanelProps {
  theme: AppTheme;
  onChangeTheme: (theme: AppTheme) => void;
  notificationDays: NotificationDaysOption;
  notificationPermission: NotificationPermissionState;
  notificationScheduleRevision?: number;
  onChangeNotificationDays: (days: NotificationDaysOption) => void;
}

export function SettingsPanel({
  theme,
  onChangeTheme,
  notificationDays,
  notificationPermission,
  notificationScheduleRevision = 0,
  onChangeNotificationDays,
}: SettingsPanelProps) {
  const [diagnostics, setDiagnostics] = useState<NotificationDiagnostics | null>(null);
  const [isLoadingDiagnostics, setIsLoadingDiagnostics] = useState<boolean>(false);
  const [isSchedulingTest, setIsSchedulingTest] = useState<boolean>(false);
  const [testFeedback, setTestFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const loadDiagnostics = useCallback(async () => {
    setIsLoadingDiagnostics(true);
    try {
      const next = await getNotificationDiagnostics();
      setDiagnostics(next);
    } finally {
      setIsLoadingDiagnostics(false);
    }
  }, []);

  useEffect(() => {
    void loadDiagnostics();
  }, [loadDiagnostics, notificationDays, notificationPermission, notificationScheduleRevision]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void loadDiagnostics();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [loadDiagnostics]);

  const handleScheduleTestNotification = useCallback(async () => {
    setIsSchedulingTest(true);
    setTestFeedback(null);
    try {
      const result = await scheduleTestNotificationIn15Seconds();
      if (result.ok) {
        setTestFeedback({
          ok: true,
          message: `Programada para las ${new Intl.DateTimeFormat('es-AR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
          }).format(new Date(result.scheduledAt))}. Podés cerrar la app para probar.`,
        });
      } else {
        setTestFeedback({ ok: false, message: result.error });
      }
      await loadDiagnostics();
    } finally {
      setIsSchedulingTest(false);
    }
  }, [loadDiagnostics]);

  const showBlockedNotice =
    notificationDays > 0 &&
    (notificationPermission === 'denied' || notificationPermission === 'unsupported');

  return (
    <div className="space-y-4">
      <h2 className="text-base font-semibold text-ink px-1.5 sm:px-0">Configuración</h2>

      <section
        aria-labelledby="theme-settings-title"
        className="rounded-2xl bg-surface border border-line p-4 sm:p-5"
      >
        <div className="mb-4">
          <h3 id="theme-settings-title" className="text-sm font-semibold text-ink">
            Tema visual
          </h3>
          <p className="mt-1 text-xs text-ink-muted">
            Elegí la paleta de colores de toda la aplicación.
          </p>
        </div>

        <div
          role="radiogroup"
          aria-labelledby="theme-settings-title"
          className="grid grid-cols-2 sm:grid-cols-4 gap-3"
        >
          {THEME_OPTIONS.map((option) => {
            const isActive = theme === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={isActive}
                onClick={() => onChangeTheme(option.id)}
                className={`min-h-[84px] flex flex-col justify-between gap-2.5 rounded-xl border p-3 text-left transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
                  isActive
                    ? 'border-accent bg-accent-soft ring-1 ring-accent/35'
                    : 'border-line-input bg-canvas hover:border-line-hover hover:bg-surface-hover'
                }`}
              >
                {/* Mini palette swatch */}
                <span
                  aria-hidden="true"
                  className="w-full h-9 rounded-lg border p-1.5 flex flex-col justify-between"
                  style={{
                    backgroundColor: option.canvas,
                    borderColor: option.border,
                  }}
                >
                  <span className="flex items-center justify-between gap-1.5">
                    <span
                      className="h-1.5 w-7 rounded-full"
                      style={{ backgroundColor: option.textBar }}
                    />
                    <span className="h-1.5 w-3 rounded-full bg-accent" />
                  </span>
                  <span
                    className="block h-3 w-full rounded border"
                    style={{
                      backgroundColor: option.surface,
                      borderColor: option.border,
                    }}
                  />
                </span>

                <span className="flex items-center justify-between gap-2 w-full">
                  <span
                    className={`text-sm font-medium ${
                      isActive ? 'text-accent-text' : 'text-ink'
                    }`}
                  >
                    {option.label}
                  </span>
                  {isActive && (
                    <Check
                      aria-hidden="true"
                      className="h-4 w-4 text-accent-text shrink-0 stroke-[2.5]"
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section
        aria-labelledby="notifications-settings-title"
        className="rounded-2xl bg-surface border border-line p-4 sm:p-5"
      >
        <div className="mb-4">
          <h3 id="notifications-settings-title" className="text-sm font-semibold text-ink">
            Notificaciones
          </h3>
          <p className="mt-1 text-xs text-ink-muted">
            Elegí cuántos días antes recibir el aviso. También se envía un recordatorio el mismo
            día del cobro a las 09:00.
          </p>
        </div>

        <div
          role="radiogroup"
          aria-labelledby="notifications-settings-title"
          className="grid grid-cols-2 sm:grid-cols-4 gap-3"
        >
          {NOTIFICATION_OPTIONS.map((option) => {
            const isActive = notificationDays === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={isActive}
                onClick={() => onChangeNotificationDays(option.value)}
                className={`min-h-[52px] flex items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-left transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
                  option.fullWidthOnRow ? 'col-span-2 sm:col-span-4' : ''
                } ${
                  isActive
                    ? 'border-accent bg-accent-soft ring-1 ring-accent/35'
                    : 'border-line-input bg-canvas hover:border-line-hover hover:bg-surface-hover'
                }`}
              >
                <span
                  className={`text-sm font-medium ${
                    isActive ? 'text-accent-text' : 'text-ink'
                  }`}
                >
                  {option.label}
                </span>
                {isActive && (
                  <Check
                    aria-hidden="true"
                    className="h-4 w-4 text-accent-text shrink-0 stroke-[2.5]"
                  />
                )}
              </button>
            );
          })}
        </div>

        {showBlockedNotice && (
          <div
            role="status"
            className="mt-4 rounded-xl border border-warning-border bg-warning-bg px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-warning-strong leading-relaxed"
          >
            <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              {notificationPermission === 'unsupported'
                ? 'Este navegador no soporta notificaciones y no se podrán enviar avisos.'
                : 'El permiso está bloqueado y no se podrán enviar notificaciones. Podés habilitarlo desde la configuración de la app o del sitio.'}
            </span>
          </div>
        )}

        {/* Temporary native notification diagnostics */}
        <div className="mt-4 pt-4 border-t border-line space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold text-ink-secondary">
              Diagnóstico de alertas (temporal)
            </h4>
            <button
              type="button"
              onClick={() => void loadDiagnostics()}
              disabled={isLoadingDiagnostics}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line-input bg-canvas px-2.5 py-1.5 text-[11px] font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                aria-hidden="true"
                className={`h-3.5 w-3.5 ${isLoadingDiagnostics ? 'animate-spin' : ''}`}
              />
              <span>Actualizar</span>
            </button>
          </div>

          <div className="rounded-xl border border-line bg-canvas px-3.5 py-3 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="text-ink-muted">Alertas pendientes</span>
              <span className="font-mono tabular-nums text-ink font-medium">
                {diagnostics
                  ? diagnostics.isNative
                    ? diagnostics.pendingCount
                    : '— (web)'
                  : '...'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-ink-muted">Próxima programada</span>
              <span className="font-mono tabular-nums text-ink text-right">
                {diagnostics
                  ? diagnostics.isNative
                    ? formatScheduledDateTime(diagnostics.nextScheduledAt)
                    : '— (web)'
                  : '...'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-ink-muted">Alarmas exactas</span>
              <span
                className={`font-medium text-right ${
                  diagnostics?.exactAlarm === 'granted'
                    ? 'text-accent-text'
                    : diagnostics?.exactAlarm === 'denied'
                      ? 'text-warning-strong'
                      : 'text-ink-secondary'
                }`}
              >
                {diagnostics ? formatExactAlarmLabel(diagnostics.exactAlarm) : '...'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleScheduleTestNotification()}
            disabled={isSchedulingTest}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-line-input bg-canvas hover:bg-surface-hover hover:border-line-hover active:scale-[0.99] px-4 py-2.5 text-sm font-medium text-ink transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            <BellRing aria-hidden="true" className="h-4 w-4 text-accent-text shrink-0" />
            <span>
              {isSchedulingTest ? 'Programando prueba...' : 'Probar notificación (15 seg)'}
            </span>
          </button>

          {testFeedback && (
            <p
              role="status"
              className={`text-xs leading-relaxed ${
                testFeedback.ok ? 'text-accent-text' : 'text-warning-strong'
              }`}
            >
              {testFeedback.message}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
