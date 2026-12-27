import { useEffect, useRef, useState } from 'react';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { CheckCircle2, Download, Loader2, X } from 'lucide-react';
import packageJson from '../../package.json';

export const APP_VERSION = packageJson.version;
export const APP_VERSION_STORAGE_KEY = 'mff_installed_app_version_v1';
export const APP_UPDATED_VERSION_STORAGE_KEY = 'app_updated_version';
export const OTA_VERSION_URL = 'https://97jota.github.io/cashflow-app/version.json';

const CHECK_COOLDOWN_MS = 10_000;
const MIN_UPDATE_DURATION_MS = 2_000;
const UPDATED_TOAST_DURATION_MS = 4_000;

interface RemoteVersionPayload {
  version: string;
  url: string;
  checksum?: string;
}

function readRawStoredAppVersion(): string | null {
  try {
    return window.localStorage.getItem(APP_VERSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

function readStoredAppVersion(): string {
  const stored = readRawStoredAppVersion();
  if (stored && stored.trim().length > 0) return stored.trim();
  return APP_VERSION;
}

function writeStoredAppVersion(version: string): void {
  try {
    window.localStorage.setItem(APP_VERSION_STORAGE_KEY, version);
  } catch {
    // Ignore storage write errors.
  }
}

function restoreStoredAppVersion(previousRaw: string | null): void {
  try {
    if (previousRaw === null) {
      window.localStorage.removeItem(APP_VERSION_STORAGE_KEY);
    } else {
      window.localStorage.setItem(APP_VERSION_STORAGE_KEY, previousRaw);
    }
  } catch {
    // Ignore storage write errors.
  }
}

function consumeUpdatedAppVersionFlag(): string | null {
  try {
    const raw = window.localStorage.getItem(APP_UPDATED_VERSION_STORAGE_KEY);
    if (!raw) return null;
    window.localStorage.removeItem(APP_UPDATED_VERSION_STORAGE_KEY);
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

function writeUpdatedAppVersionFlag(version: string): void {
  try {
    window.localStorage.setItem(APP_UPDATED_VERSION_STORAGE_KEY, version);
  } catch {
    // Ignore storage write errors.
  }
}

function clearUpdatedAppVersionFlag(): void {
  try {
    window.localStorage.removeItem(APP_UPDATED_VERSION_STORAGE_KEY);
  } catch {
    // Ignore storage write errors.
  }
}

function formatDisplayVersion(version: string): string {
  return `v${version.trim().replace(/^v/i, '')}`;
}

function getErrorDetail(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (error && typeof error === 'object') {
    const candidate = error as { message?: unknown; errorMessage?: unknown; code?: unknown };
    const msg =
      typeof candidate.message === 'string' && candidate.message.trim()
        ? candidate.message.trim()
        : typeof candidate.errorMessage === 'string' && candidate.errorMessage.trim()
          ? candidate.errorMessage.trim()
          : '';
    if (msg) {
      return typeof candidate.code === 'string' && candidate.code.trim()
        ? `${msg} (${candidate.code.trim()})`
        : msg;
    }
  }
  const asString = String(error);
  if (asString && asString !== '[object Object]') return asString;
  try {
    return JSON.stringify(error);
  } catch {
    return 'Error desconocido';
  }
}

function parseSemver(version: string): number[] | null {
  const cleaned = version.trim().replace(/^v/i, '');
  if (!/^\d+(\.\d+)*$/.test(cleaned)) return null;
  return cleaned.split('.').map((part) => Number(part));
}

function isRemoteVersionNewer(remote: string, local: string): boolean {
  const trimmedRemote = remote.trim();
  const trimmedLocal = local.trim();
  if (!trimmedRemote || trimmedRemote === trimmedLocal) return false;

  const remoteParts = parseSemver(trimmedRemote);
  const localParts = parseSemver(trimmedLocal);
  if (remoteParts && localParts) {
    const maxLen = Math.max(remoteParts.length, localParts.length);
    for (let i = 0; i < maxLen; i += 1) {
      const r = remoteParts[i] ?? 0;
      const l = localParts[i] ?? 0;
      if (r !== l) return r > l;
    }
    return false;
  }

  return true;
}

function parseRemoteVersionPayload(raw: unknown): RemoteVersionPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as { version?: unknown; url?: unknown; checksum?: unknown };
  const version = typeof candidate.version === 'string' ? candidate.version.trim() : '';
  const url = typeof candidate.url === 'string' ? candidate.url.trim() : '';
  const checksum = typeof candidate.checksum === 'string' ? candidate.checksum.trim() : '';

  if (!version || !url) return null;
  if (!/^https?:\/\//i.test(url)) return null;

  return checksum ? { version, url, checksum } : { version, url };
}

export function AppUpdateBanner() {
  const [availableUpdate, setAvailableUpdate] = useState<RemoteVersionPayload | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [downloadError, setDownloadError] = useState<{
    message: string;
    detail: string;
  } | null>(null);
  const [updatedToastVersion, setUpdatedToastVersion] = useState<string | null>(null);

  const isDownloadingRef = useRef(false);
  const isCheckingRef = useRef(false);
  const lastCheckAtRef = useRef(0);
  const toastRef = useRef<HTMLDivElement | null>(null);

  // Consume the post-update confirmation flag immediately on startup.
  useEffect(() => {
    const justUpdatedVersion = consumeUpdatedAppVersionFlag();
    if (justUpdatedVersion) {
      setUpdatedToastVersion(justUpdatedVersion);
    }
  }, []);

  // Auto-dismiss confirmation toast after 4s or when tapping outside.
  useEffect(() => {
    if (!updatedToastVersion) return;

    const timer = window.setTimeout(() => {
      setUpdatedToastVersion(null);
    }, UPDATED_TOAST_DURATION_MS);

    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node | null;
      if (target && toastRef.current?.contains(target)) return;
      setUpdatedToastVersion(null);
    }

    document.addEventListener('pointerdown', handlePointerDown);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [updatedToastVersion]);

  useEffect(() => {
    let isNative = false;
    try {
      isNative = Capacitor.isNativePlatform();
    } catch {
      return;
    }
    if (!isNative) return;

    let cancelled = false;

    void CapacitorUpdater.notifyAppReady().catch(() => {
      // Ignore readiness errors so app startup is never blocked.
    });

    async function checkForUpdate() {
      if (cancelled || isDownloadingRef.current || isCheckingRef.current) return;

      const now = Date.now();
      if (lastCheckAtRef.current > 0 && now - lastCheckAtRef.current < CHECK_COOLDOWN_MS) {
        return;
      }

      lastCheckAtRef.current = now;
      isCheckingRef.current = true;

      try {
        const response = await fetch(`${OTA_VERSION_URL}?t=${Date.now()}`, {
          method: 'GET',
          cache: 'no-store',
        });
        if (!response.ok) return;

        const json: unknown = await response.json();
        const remote = parseRemoteVersionPayload(json);
        if (!remote || cancelled || isDownloadingRef.current) return;

        const currentVersion = readStoredAppVersion();
        if (isRemoteVersionNewer(remote.version, currentVersion)) {
          setAvailableUpdate(remote);
        }
      } catch {
        // Silently ignore offline mode, 404, or invalid JSON responses.
      } finally {
        isCheckingRef.current = false;
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        void checkForUpdate();
      }
    }

    function handleWindowFocus() {
      void checkForUpdate();
    }

    void checkForUpdate();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleWindowFocus);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, []);

  if (!availableUpdate && !updatedToastVersion) return null;

  async function handleUpdate() {
    if (!availableUpdate || isDownloadingRef.current) return;

    isDownloadingRef.current = true;
    setIsDownloading(true);
    setProgress(0);
    setDownloadError(null);

    const previousRawVersion = readRawStoredAppVersion();
    let didWriteVersion = false;
    let headStatusText = 'HEAD: sin ejecutar';
    let downloadFailedEventText = '';
    let updaterListener: PluginListenerHandle | null = null;
    let nativeHasProgress = false;
    let nativePercent = 0;
    let downloadDone = false;
    let maxDisplayedPercent = 0;
    let rafId: number | null = null;
    let minDelayTimerId: number | null = null;
    let isActive = true;

    const startTime = performance.now();

    function stopProgressLoop() {
      isActive = false;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    function updateProgressFrame(now: number) {
      if (!isActive) return;

      const timeRatio = Math.min(1, (now - startTime) / MIN_UPDATE_DURATION_MS);
      const downloadRatio = downloadDone
        ? 1
        : nativeHasProgress
          ? Math.min(0.95, nativePercent / 100)
          : Math.min(0.92, timeRatio);
      const nextPercent = Math.round(Math.min(timeRatio, downloadRatio) * 100);

      if (nextPercent > maxDisplayedPercent) {
        maxDisplayedPercent = nextPercent;
        setProgress(nextPercent);
      }

      if (timeRatio < 1 || !downloadDone) {
        rafId = window.requestAnimationFrame(updateProgressFrame);
      } else {
        rafId = null;
      }
    }

    rafId = window.requestAnimationFrame(updateProgressFrame);

    try {
      try {
        updaterListener = await CapacitorUpdater.addListener('updaterEvent', (event) => {
          if (event.type === 'download') {
            const rawPercent = Number(event.data?.percent);
            if (Number.isFinite(rawPercent)) {
              nativeHasProgress = true;
              nativePercent = Math.max(0, Math.min(100, rawPercent));
            }
            return;
          }
          if (event.type !== 'downloadFailed') return;
          try {
            downloadFailedEventText = `downloadFailed: ${JSON.stringify(event.data)}`;
          } catch {
            downloadFailedEventText = `downloadFailed: ${String(event.data)}`;
          }
        });
      } catch {
        // Ignore listener registration errors so download can still run.
      }

      const targetUpdate = availableUpdate;
      const downloadPromise = (async () => {
        try {
          const headResponse = await fetch(targetUpdate.url, {
            method: 'HEAD',
            cache: 'no-store',
          });
          headStatusText = `HEAD: HTTP ${headResponse.status}${headResponse.statusText ? ` ${headResponse.statusText}` : ''}`;
        } catch (headError) {
          headStatusText = `HEAD error: ${getErrorDetail(headError)}`;
        }

        const downloaded = await CapacitorUpdater.download({
          url: targetUpdate.url,
          version: targetUpdate.version,
          ...(targetUpdate.checksum ? { checksum: targetUpdate.checksum } : {}),
        });

        if (!downloaded || typeof downloaded.id !== 'string' || !downloaded.id.trim()) {
          throw new Error('La descarga no devolvió un ID de bundle válido.');
        }

        downloadDone = true;
        return downloaded;
      })();

      const minDelayPromise = new Promise<void>((resolve) => {
        minDelayTimerId = window.setTimeout(() => {
          minDelayTimerId = null;
          resolve();
        }, MIN_UPDATE_DURATION_MS);
      });

      const [bundle] = await Promise.all([downloadPromise, minDelayPromise]);

      stopProgressLoop();
      setProgress(100);

      // Persist target version and confirmation flag right before set() because set() reloads the WebView immediately.
      writeStoredAppVersion(targetUpdate.version);
      writeUpdatedAppVersionFlag(targetUpdate.version);
      didWriteVersion = true;
      await CapacitorUpdater.set({ id: bundle.id });
    } catch (error) {
      stopProgressLoop();
      if (didWriteVersion) {
        restoreStoredAppVersion(previousRawVersion);
        clearUpdatedAppVersionFlag();
      }
      const details = [getErrorDetail(error), headStatusText];
      if (downloadFailedEventText) {
        details.push(downloadFailedEventText);
      }
      isDownloadingRef.current = false;
      setIsDownloading(false);
      setProgress(0);
      setDownloadError({
        message: 'No se pudo descargar la actualización.',
        detail: details.join(' | '),
      });
    } finally {
      stopProgressLoop();
      if (minDelayTimerId !== null) {
        window.clearTimeout(minDelayTimerId);
        minDelayTimerId = null;
      }
      if (updaterListener) {
        void updaterListener.remove().catch(() => {
          // Ignore listener cleanup errors.
        });
      }
    }
  }

  return (
    <div className="fixed left-4 right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] sm:left-auto sm:right-6 sm:bottom-6 sm:w-full sm:max-w-sm z-40 flex flex-col gap-2.5 pointer-events-none">
      {updatedToastVersion && (
        <div
          ref={toastRef}
          role="status"
          aria-live="polite"
          className="pointer-events-auto rounded-2xl bg-surface border border-accent-border px-4 py-3 shadow-[var(--theme-shadow)] flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-7 w-7 rounded-xl bg-accent-soft border border-accent-border flex items-center justify-center shrink-0">
              <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-accent-text" />
            </div>
            <p className="text-sm font-medium text-accent-text leading-snug">
              ¡App actualizada a {formatDisplayVersion(updatedToastVersion)}!
            </p>
          </div>
          <button
            type="button"
            onClick={() => setUpdatedToastVersion(null)}
            aria-label="Cerrar aviso de actualización completada"
            className="min-h-[32px] min-w-[32px] -my-1 -mr-1 inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {availableUpdate && (
        <div
          role="dialog"
          aria-live="polite"
          aria-labelledby="ota-update-title"
          className="pointer-events-auto rounded-2xl bg-surface border border-accent-border p-4 shadow-[var(--theme-shadow)]"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="mt-0.5 h-8 w-8 rounded-xl bg-accent-soft border border-accent-border flex items-center justify-center shrink-0">
                {isDownloading ? (
                  <Loader2 aria-hidden="true" className="h-4 w-4 text-accent-text animate-spin" />
                ) : (
                  <Download aria-hidden="true" className="h-4 w-4 text-accent-text" />
                )}
              </div>
              <div className="min-w-0">
                <p id="ota-update-title" className="text-sm font-semibold text-ink leading-snug">
                  {isDownloading ? 'Actualizando...' : 'Nueva actualización disponible'}
                </p>
                <p className="mt-0.5 text-xs text-ink-muted font-mono tabular-nums">
                  {formatDisplayVersion(availableUpdate.version)}
                </p>
              </div>
            </div>

            {!isDownloading && (
              <button
                type="button"
                onClick={() => setAvailableUpdate(null)}
                aria-label="Cerrar aviso de actualización"
                className="min-h-[32px] min-w-[32px] -mt-1 -mr-1 inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {isDownloading && (
            <div className="mt-3 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-ink-muted tabular-nums">
                <span>Descargando e instalando...</span>
                <span className="font-mono font-medium text-accent-text">{progress}%</span>
              </div>
              <div
                role="progressbar"
                aria-label="Progreso de la actualización"
                aria-valuenow={progress}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2 w-full rounded-full bg-canvas border border-line overflow-hidden"
              >
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-100 ease-out"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {downloadError && (
            <div role="alert" className="mt-2.5 space-y-1">
              <p className="text-xs text-warning-strong leading-snug">{downloadError.message}</p>
              <p className="text-[11px] font-mono text-ink-muted leading-snug break-words">
                {downloadError.detail}
              </p>
            </div>
          )}

          <div className="mt-3.5 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={isDownloading}
              onClick={() => setAvailableUpdate(null)}
              className="min-h-[38px] px-3.5 rounded-xl border border-line-input bg-canvas hover:bg-surface-hover text-xs font-medium text-ink-button transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              Después
            </button>
            <button
              type="button"
              disabled={isDownloading}
              onClick={() => void handleUpdate()}
              className="min-h-[38px] px-4 rounded-xl bg-accent hover:bg-accent-hover text-xs font-semibold text-accent-ink transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {isDownloading ? 'Actualizando...' : 'Actualizar'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
