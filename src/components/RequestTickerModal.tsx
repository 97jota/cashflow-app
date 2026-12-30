import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Loader2, X } from 'lucide-react';

const REQUEST_TICKER_ENDPOINT =
  'https://script.google.com/macros/s/AKfycbytP5qhF67-XhLVsYTeO90tUStF6hwM__wAbdzeiSo4Gw43aNjAjwyU4pR9iJh1Br0INw/exec';
const REQUESTED_TICKERS_STORAGE_KEY = 'cashflow_requested_tickers';
const REQUEST_TIMESTAMPS_STORAGE_KEY = 'cashflow_request_timestamps';
const TICKER_REGEX = /^[A-Z0-9]{3,8}$/;
const COOLDOWN_MS = 60 * 1000;
const WINDOW_24H_MS = 24 * 60 * 60 * 1000;
const MAX_REQUESTS_PER_24H = 3;

interface RequestTickerModalProps {
  isOpen: boolean;
  initialTicker?: string;
  availableTickers: string[];
  onClose: () => void;
}

interface AppsScriptResponse {
  ok?: boolean;
  status?: string;
  error?: string;
}

function normalizeTicker(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, '');
}

function readRequestedTickers(): string[] {
  try {
    const raw = window.localStorage.getItem(REQUESTED_TICKERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string')
      .map((item) => normalizeTicker(item))
      .filter(Boolean);
  } catch {
    return [];
  }
}

function saveRequestedTicker(ticker: string): void {
  try {
    const existing = readRequestedTickers();
    if (existing.includes(ticker)) return;
    window.localStorage.setItem(
      REQUESTED_TICKERS_STORAGE_KEY,
      JSON.stringify([...existing, ticker]),
    );
  } catch {
    // Ignore storage write failures.
  }
}

function readRecentTimestamps(now: number): number[] {
  try {
    const raw = window.localStorage.getItem(REQUEST_TIMESTAMPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is number => typeof item === 'number' && Number.isFinite(item))
      .filter((ts) => ts <= now && now - ts < WINDOW_24H_MS)
      .sort((a, b) => a - b);
  } catch {
    return [];
  }
}

function saveRequestTimestamp(now: number): void {
  try {
    const recent = readRecentTimestamps(now);
    window.localStorage.setItem(
      REQUEST_TIMESTAMPS_STORAGE_KEY,
      JSON.stringify([...recent, now]),
    );
  } catch {
    // Ignore storage write failures.
  }
}

export function RequestTickerModal({
  isOpen,
  initialTicker = '',
  availableTickers,
  onClose,
}: RequestTickerModalProps) {
  const pointerDownOnBackdropRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [tickerInput, setTickerInput] = useState<string>('');
  const [botcheck, setBotcheck] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTickerInput(normalizeTicker(initialTicker));
    setBotcheck(false);
    setError(null);
    setIsSubmitting(false);
    setSuccessMessage(null);
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen, initialTicker]);

  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) {
        event.preventDefault();
        setTickerInput('');
        setBotcheck(false);
        setError(null);
        setSuccessMessage(null);
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  function handleClose() {
    if (isSubmitting) return;
    setTickerInput('');
    setBotcheck(false);
    setError(null);
    setSuccessMessage(null);
    onClose();
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (isSubmitting || successMessage) return;

    // Silent cancel if honeypot checkbox is checked.
    if (botcheck) return;

    const ticker = normalizeTicker(tickerInput);
    setTickerInput(ticker);
    setError(null);

    if (!TICKER_REGEX.test(ticker)) {
      setError('Ingresá un ticker válido (solo letras y números, entre 3 y 8 caracteres).');
      inputRef.current?.focus();
      return;
    }

    const existsInCatalog = availableTickers.some((item) => normalizeTicker(item) === ticker);
    if (existsInCatalog) {
      setError(`El ticker ${ticker} ya está disponible en la app.`);
      inputRef.current?.focus();
      return;
    }

    const requestedTickers = readRequestedTickers();
    if (requestedTickers.includes(ticker)) {
      setError(`Ya recibimos tu solicitud para ${ticker}.`);
      return;
    }

    const now = Date.now();
    const recentTimestamps = readRecentTimestamps(now);
    const lastTimestamp = recentTimestamps[recentTimestamps.length - 1];
    if (lastTimestamp !== undefined && now - lastTimestamp < COOLDOWN_MS) {
      const remainingSeconds = Math.max(1, Math.ceil((COOLDOWN_MS - (now - lastTimestamp)) / 1000));
      setError(`Esperá ${remainingSeconds} segundos antes de enviar otra solicitud.`);
      return;
    }

    if (recentTimestamps.length >= MAX_REQUESTS_PER_24H) {
      setError('Alcanzaste el máximo de 3 solicitudes en las últimas 24 horas. Intentá más tarde.');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch(REQUEST_TICKER_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify({ ticker, botcheck: '' }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = (await response.json()) as AppsScriptResponse;
      if (data?.ok === true) {
        saveRequestedTicker(ticker);
        saveRequestTimestamp(Date.now());

        if (data.status === 'duplicate') {
          setSuccessMessage(
            `El ticker ${ticker} ya había sido solicitado anteriormente. Lo vamos a revisar.`,
          );
        } else {
          setSuccessMessage(`¡Listo! Recibimos tu pedido de ${ticker}.`);
        }
        return;
      }

      setError('No pudimos registrar tu solicitud. Intentá nuevamente en unos instantes.');
    } catch {
      setError('No pudimos enviar tu solicitud. Verificá tu conexión e intentá nuevamente.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-start sm:items-center justify-center bg-[var(--theme-backdrop)] backdrop-blur-sm px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-6 overflow-y-auto"
      onPointerDown={(event) => {
        pointerDownOnBackdropRef.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pointerDownOnBackdropRef.current && event.target === event.currentTarget) {
          handleClose();
        }
        pointerDownOnBackdropRef.current = false;
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="request-ticker-modal-title"
        className="w-full max-w-sm rounded-2xl bg-surface border border-line-strong overflow-hidden shadow-[var(--theme-shadow)]"
      >
        <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-3">
          <h2 id="request-ticker-modal-title" className="text-base font-semibold text-ink">
            Solicitar nuevo ticker
          </h2>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            aria-label="Cerrar ventana"
            className="min-h-[44px] min-w-[44px] -my-2 -mr-2 inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {successMessage ? (
          <div className="p-5 space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-accent-border bg-accent-soft px-3.5 py-3 text-sm text-ink leading-relaxed">
              <CheckCircle2
                aria-hidden="true"
                className="h-5 w-5 text-accent-text shrink-0 mt-0.5"
              />
              <p role="status">{successMessage}</p>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={handleClose}
                className="w-full sm:w-auto min-h-[44px] px-5 py-2 rounded-xl bg-accent hover:bg-accent-hover active:scale-[0.99] text-sm font-semibold text-accent-ink transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                Cerrar
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(event) => void handleSubmit(event)} className="p-5 space-y-4" noValidate>
            <input
              type="checkbox"
              name="botcheck"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              checked={botcheck}
              onChange={(e) => setBotcheck(e.target.checked)}
              style={{ display: 'none' }}
            />

            <div>
              <label
                htmlFor="request-ticker-input"
                className="block text-[13px] font-medium text-ink-secondary mb-1.5"
              >
                Ticker exacto
              </label>
              <input
                ref={inputRef}
                id="request-ticker-input"
                type="text"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                disabled={isSubmitting}
                value={tickerInput}
                onChange={(e) => {
                  setTickerInput(e.target.value.toUpperCase().replace(/\s+/g, ''));
                  if (error) setError(null);
                }}
                placeholder="Ej: AL30, YMCHO, S29E7..."
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-line-input px-3.5 py-2.5 font-mono text-sm text-ink placeholder:font-sans placeholder:text-ink-dim focus:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/25 disabled:opacity-50 transition-colors"
              />
              {error ? (
                <p role="alert" className="mt-1.5 text-xs text-danger">
                  {error}
                </p>
              ) : (
                <p className="mt-1.5 text-xs text-ink-muted">
                  Recibiremos tu pedido para evaluarlo y sumarlo a la app.
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleClose}
                disabled={isSubmitting}
                className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 rounded-xl border border-line-input bg-canvas hover:bg-surface-hover text-sm font-medium text-ink-bright hover:text-ink transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl bg-accent hover:bg-accent-hover active:scale-[0.99] text-sm font-semibold text-accent-ink transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                {isSubmitting && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />}
                <span>{isSubmitting ? 'Enviando...' : 'Enviar'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
