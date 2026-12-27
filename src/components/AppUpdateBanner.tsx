import { useEffect, useState } from 'react';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { Download, Loader2, X } from 'lucide-react';

export const APP_VERSION = '1.0.0';
export const APP_VERSION_STORAGE_KEY = 'mff_installed_app_version_v1';
export const OTA_VERSION_URL = 'https://97jota.github.io/cashflow-app/version.json';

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
  const [downloadError, setDownloadError] = useState<{
    message: string;
    detail: string;
  } | null>(null);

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
      try {
        const response = await fetch(`${OTA_VERSION_URL}?t=${Date.now()}`, {
          method: 'GET',
          cache: 'no-store',
        });
        if (!response.ok) return;

        const json: unknown = await response.json();
        const remote = parseRemoteVersionPayload(json);
        if (!remote || cancelled) return;

        const currentVersion = readStoredAppVersion();
        if (isRemoteVersionNewer(remote.version, currentVersion)) {
          setAvailableUpdate(remote);
        }
      } catch {
        // Silently ignore offline mode, 404, or invalid JSON responses.
      }
    }

    void checkForUpdate();

    return () => {
      cancelled = true;
    };
  }, []);

  if (!availableUpdate) return null;

  async function handleUpdate() {
    if (!availableUpdate || isDownloading) return;
    setIsDownloading(true);
    setDownloadError(null);

    const previousRawVersion = readRawStoredAppVersion();
    let didWriteVersion = false;
    let headStatusText = 'HEAD: sin ejecutar';
    let downloadFailedEventText = '';
    let failedListener: PluginListenerHandle | null = null;

    try {
      try {
        const headResponse = await fetch(availableUpdate.url, {
          method: 'HEAD',
          cache: 'no-store',
        });
        headStatusText = `HEAD: HTTP ${headResponse.status}${headResponse.statusText ? ` ${headResponse.statusText}` : ''}`;
      } catch (headError) {
        headStatusText = `HEAD error: ${getErrorDetail(headError)}`;
      }

      try {
        failedListener = await CapacitorUpdater.addListener('updaterEvent', (event) => {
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

      const bundle = await CapacitorUpdater.download({
        url: availableUpdate.url,
        version: availableUpdate.version,
        ...(availableUpdate.checksum ? { checksum: availableUpdate.checksum } : {}),
      });

      if (!bundle || typeof bundle.id !== 'string' || !bundle.id.trim()) {
        throw new Error('La descarga no devolvió un ID de bundle válido.');
      }

      // Persist target version right before set() because set() reloads the WebView immediately.
      writeStoredAppVersion(availableUpdate.version);
      didWriteVersion = true;
      await CapacitorUpdater.set({ id: bundle.id });
    } catch (error) {
      if (didWriteVersion) {
        restoreStoredAppVersion(previousRawVersion);
      }
      const details = [getErrorDetail(error), headStatusText];
      if (downloadFailedEventText) {
        details.push(downloadFailedEventText);
      }
      setIsDownloading(false);
      setDownloadError({
        message: 'No se pudo descargar la actualización.',
        detail: details.join(' | '),
      });
    } finally {
      if (failedListener) {
        void failedListener.remove().catch(() => {
          // Ignore listener cleanup errors.
        });
      }
    }
  }

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-labelledby="ota-update-title"
      className="fixed left-4 right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] sm:left-auto sm:right-6 sm:bottom-6 sm:w-full sm:max-w-sm z-40 rounded-2xl bg-surface border border-accent-border p-4 shadow-[var(--theme-shadow)]"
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
              {isDownloading ? 'Descargando actualización...' : 'Nueva actualización disponible'}
            </p>
            <p className="mt-0.5 text-xs text-ink-muted font-mono tabular-nums">
              v{availableUpdate.version}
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
          {isDownloading ? 'Descargando...' : 'Actualizar'}
        </button>
      </div>
    </div>
  );
}
