import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, CheckCircle2, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { BondsCatalog, PortfolioPosition, WholesaleFxRate } from '../types';
import { formatNominales, parseNumericInput } from '../utils/cashflow';
import { AddPositionModal } from './AddPositionModal';
import { AjusteBadge } from './AjusteBadge';
import { AssetCashFlowModal } from './AssetCashFlowModal';

const TOAST_DURATION_MS = 3500;
const TOAST_EXIT_MS = 260;

interface PortfolioToastState {
  id: number;
  tone: 'success' | 'danger';
  message: string;
}

interface PortfolioPanelProps {
  catalog: BondsCatalog | null;
  positions: PortfolioPosition[];
  isLoading: boolean;
  wholesaleFx?: WholesaleFxRate | null;
  onAddOrUpdate: (ticker: string, nominales: number, mode: 'add' | 'replace') => void;
  onRemove: (ticker: string) => void;
}

export function PortfolioPanel({
  catalog,
  positions,
  isLoading,
  wholesaleFx = null,
  onAddOrUpdate,
  onRemove,
}: PortfolioPanelProps) {
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<PortfolioToastState | null>(null);
  const [isToastVisible, setIsToastVisible] = useState<boolean>(false);
  const toastIdRef = useRef<number>(0);
  const toastHideTimerRef = useRef<number | null>(null);
  const toastUnmountTimerRef = useRef<number | null>(null);

  const [editingTicker, setEditingTicker] = useState<string | null>(null);
  const [editInput, setEditInput] = useState<string>('');
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDeleteTicker, setConfirmDeleteTicker] = useState<string | null>(null);
  const [selectedTickerForModal, setSelectedTickerForModal] = useState<string | null>(null);

  function clearToastTimers() {
    if (toastHideTimerRef.current !== null) {
      window.clearTimeout(toastHideTimerRef.current);
      toastHideTimerRef.current = null;
    }
    if (toastUnmountTimerRef.current !== null) {
      window.clearTimeout(toastUnmountTimerRef.current);
      toastUnmountTimerRef.current = null;
    }
  }

  function dismissToast() {
    clearToastTimers();
    setIsToastVisible(false);
    toastUnmountTimerRef.current = window.setTimeout(() => {
      toastUnmountTimerRef.current = null;
      setToast(null);
    }, TOAST_EXIT_MS);
  }

  function showToast(tone: 'success' | 'danger', message: string) {
    clearToastTimers();
    toastIdRef.current += 1;
    setToast({ id: toastIdRef.current, tone, message });
    window.requestAnimationFrame(() => {
      setIsToastVisible(true);
    });
    toastHideTimerRef.current = window.setTimeout(() => {
      toastHideTimerRef.current = null;
      setIsToastVisible(false);
      toastUnmountTimerRef.current = window.setTimeout(() => {
        toastUnmountTimerRef.current = null;
        setToast(null);
      }, TOAST_EXIT_MS);
    }, TOAST_DURATION_MS);
  }

  useEffect(() => {
    return () => {
      clearToastTimers();
    };
  }, []);

  function startEdit(pos: PortfolioPosition) {
    setConfirmDeleteTicker(null);
    setEditingTicker(pos.ticker);
    setEditInput(String(pos.nominales));
    setEditError(null);
  }

  function cancelEdit() {
    setEditingTicker(null);
    setEditInput('');
    setEditError(null);
  }

  function saveEdit(ticker: string) {
    const parsed = parseNumericInput(editInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setEditError('Debe ser mayor a 0.');
      return;
    }
    onAddOrUpdate(ticker, parsed, 'replace');
    setEditingTicker(null);
    setEditInput('');
    setEditError(null);
    showToast('success', `Actualizado: ${ticker} (${formatNominales(parsed)} nom.)`);
  }

  function handleConfirmDelete(ticker: string) {
    const existing = positions.find((p) => p.ticker === ticker);
    onRemove(ticker);
    setConfirmDeleteTicker(null);
    if (selectedTickerForModal === ticker) setSelectedTickerForModal(null);
    showToast(
      'danger',
      existing
        ? `Eliminado: ${ticker} (${formatNominales(existing.nominales)} nom.)`
        : `Eliminado: ${ticker}`,
    );
  }

  const selectedPositionForModal = selectedTickerForModal
    ? positions.find((p) => p.ticker === selectedTickerForModal) ?? null
    : null;

  const canAdd = !isLoading && (catalog?.tickers.length ?? 0) > 0;

  return (
    <div className="space-y-4">
      <div className="px-4 sm:px-0 flex items-baseline justify-between gap-3">
        <h2 className="text-base font-semibold text-ink">Mi Cartera</h2>
        {!isLoading && positions.length > 0 && (
          <span className="text-xs text-ink-muted tabular-nums">
            {positions.length} {positions.length === 1 ? 'activo' : 'activos'}
          </span>
        )}
      </div>

      <div className="rounded-none sm:rounded-2xl bg-surface border-y sm:border border-line overflow-hidden">
        {isLoading ? (
          <div className="divide-y divide-line" aria-busy="true">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="px-4 sm:px-5 py-4 flex items-center justify-between gap-4">
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-32 rounded bg-skeleton animate-pulse" />
                  <div className="h-3 w-52 rounded bg-skeleton-soft animate-pulse" />
                </div>
                <div className="h-4 w-20 rounded bg-skeleton animate-pulse" />
              </div>
            ))}
          </div>
        ) : positions.length === 0 ? (
          <div className="px-4 sm:px-6 py-14 text-center max-w-sm mx-auto">
            <p className="text-base font-medium text-ink">Todavía no cargaste activos</p>
            <p className="mt-1.5 text-sm text-ink-muted leading-relaxed">
              Tocá el botón de abajo para agregar tus bonos u obligaciones negociables y calcular tu
              flujo de fondos.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-line" aria-label="Posiciones en cartera">
            {positions.map((pos) => {
              const bond = catalog?.bonos[pos.ticker];
              const isEditing = editingTicker === pos.ticker;
              const isConfirmingDelete = confirmDeleteTicker === pos.ticker;

              return (
                <li key={pos.ticker}>
                  {isEditing ? (
                    <div className="px-4 sm:px-5 py-4 space-y-2 max-w-md">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-semibold text-ink">
                          Editar {pos.ticker}
                        </span>
                        <span className="text-xs text-ink-muted">Nominales totales</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          inputMode="decimal"
                          autoFocus
                          aria-label={`Nominales de ${pos.ticker}`}
                          value={editInput}
                          onChange={(e) => {
                            setEditInput(e.target.value);
                            if (editError) setEditError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              saveEdit(pos.ticker);
                            } else if (e.key === 'Escape') {
                              cancelEdit();
                            }
                          }}
                          className="flex-1 min-w-0 min-h-[44px] rounded-xl bg-canvas border border-line-strong px-3 py-2 font-mono tabular-nums text-sm text-ink focus:outline-none focus-visible:border-accent"
                        />
                        <button
                          type="button"
                          onClick={() => saveEdit(pos.ticker)}
                          aria-label={`Guardar ${pos.ticker}`}
                          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-accent hover:bg-accent-hover text-accent-ink transition-colors cursor-pointer"
                        >
                          <Check className="h-4 w-4 stroke-[2.5]" />
                        </button>
                        <button
                          type="button"
                          onClick={cancelEdit}
                          aria-label="Cancelar edición"
                          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-line-input text-ink-secondary hover:text-ink hover:bg-surface-hover transition-colors cursor-pointer"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      {editError && <p className="text-xs text-danger">{editError}</p>}
                    </div>
                  ) : isConfirmingDelete ? (
                    <div className="px-4 sm:px-5 py-4 flex items-center justify-between gap-3 min-h-[44px]">
                      <p className="text-sm text-ink">
                        ¿Eliminar <span className="font-mono font-semibold">{pos.ticker}</span>?
                      </p>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleConfirmDelete(pos.ticker)}
                          className="min-h-[40px] px-3 rounded-lg bg-danger-bg border border-danger-border text-danger-strong hover:bg-danger-bg-hover text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Eliminar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTicker(null)}
                          className="min-h-[40px] px-3 rounded-lg border border-line-input text-ink-secondary hover:text-ink text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      role="button"
                      tabIndex={0}
                      aria-label={`Ver flujo futuro de ${pos.ticker}`}
                      onClick={() => setSelectedTickerForModal(pos.ticker)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedTickerForModal(pos.ticker);
                        }
                      }}
                      className="px-4 sm:px-5 py-3.5 hover:bg-surface-hover/50 active:bg-surface-hover transition-colors cursor-pointer focus:outline-none focus-visible:bg-surface-hover focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent/60"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1 flex items-center gap-1.5 whitespace-nowrap">
                          <span className="font-mono text-sm font-semibold text-ink shrink-0">
                            {pos.ticker}
                          </span>
                          {bond && <AjusteBadge ajuste={bond.ajuste} />}
                          {bond ? (
                            <>
                              <span aria-hidden="true" className="text-xs text-ink-dim shrink-0">
                                ·
                              </span>
                              <span className="font-mono text-xs text-ink-bright shrink-0">
                                {bond.moneda}
                              </span>
                              <span aria-hidden="true" className="text-xs text-ink-dim shrink-0">
                                ·
                              </span>
                              <span className="text-xs text-ink-muted min-w-0 truncate">
                                {bond.tipo}
                              </span>
                            </>
                          ) : (
                            <span className="text-xs text-warning min-w-0 truncate">
                              <span aria-hidden="true">· </span>
                              No está en la base
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              startEdit(pos);
                            }}
                            onKeyDown={(e) => e.stopPropagation()}
                            aria-label={`Editar nominales de ${pos.ticker}`}
                            className="min-h-[40px] min-w-[40px] -my-1.5 inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors cursor-pointer"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingTicker(null);
                              setConfirmDeleteTicker(pos.ticker);
                            }}
                            onKeyDown={(e) => e.stopPropagation()}
                            aria-label={`Eliminar ${pos.ticker}`}
                            className="min-h-[40px] min-w-[40px] -my-1.5 -mr-2 inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-danger hover:bg-danger-bg transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <p className="mt-1.5 text-left leading-tight">
                        <span className="font-mono tabular-nums text-[15px] sm:text-base font-semibold text-ink">
                          {formatNominales(pos.nominales)}
                        </span>{' '}
                        <span className="text-xs font-sans font-normal text-ink-muted">
                          {pos.nominales === 1 ? 'nominal' : 'nominales'}
                        </span>
                      </p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Prominent Add / Sum CTA anchored above the bottom nav on mobile, clean at bottom on desktop */}
      <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] sm:static mt-5 px-4 sm:px-0 z-20 flex justify-center sm:justify-end">
        <button
          type="button"
          onClick={() => setIsAddModalOpen(true)}
          disabled={!canAdd}
          className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-accent hover:bg-accent-hover active:scale-[0.99] text-accent-ink font-semibold text-sm px-6 py-3 shadow-lg shadow-slate-900/15 dark:shadow-black/30 sm:shadow-none transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
        >
          <Plus aria-hidden="true" className="h-4 w-4 shrink-0 stroke-[2.5]" />
          <span>Agregar / Sumar</span>
        </button>
      </div>

      <AddPositionModal
        isOpen={isAddModalOpen}
        catalog={catalog}
        positions={positions}
        isLoading={isLoading}
        onClose={() => setIsAddModalOpen(false)}
        onAddOrUpdate={onAddOrUpdate}
        onSuccess={(msg) => showToast('success', msg)}
      />

      <AssetCashFlowModal
        position={selectedPositionForModal}
        catalog={catalog}
        wholesaleFx={wholesaleFx}
        onClose={() => setSelectedTickerForModal(null)}
      />

      {toast &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed left-4 right-4 bottom-[calc(8.5rem+env(safe-area-inset-bottom))] sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:bottom-6 sm:w-auto sm:max-w-md z-30 flex justify-center pointer-events-none">
            <button
              key={toast.id}
              type="button"
              role="status"
              aria-live="polite"
              onClick={dismissToast}
              aria-label={`${toast.message} Tocá para cerrar`}
              className={`pointer-events-auto relative overflow-hidden max-w-full rounded-2xl border bg-surface px-4 py-2.5 shadow-[var(--theme-shadow)] flex items-center gap-2.5 text-left cursor-pointer transition-all duration-250 ease-out ${
                isToastVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
              } ${toast.tone === 'danger' ? 'border-danger-border' : 'border-accent-border'}`}
            >
              <span
                aria-hidden="true"
                className={`absolute inset-0 pointer-events-none ${
                  toast.tone === 'danger' ? 'bg-danger-bg' : 'bg-accent-soft'
                }`}
              />
              <span
                className={`relative z-10 h-6 w-6 rounded-lg border flex items-center justify-center shrink-0 ${
                  toast.tone === 'danger'
                    ? 'bg-danger-bg border-danger-border text-danger'
                    : 'bg-accent-soft border-accent-border text-accent-text'
                }`}
              >
                {toast.tone === 'danger' ? (
                  <Trash2 className="h-3.5 w-3.5" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
              </span>
              <span
                className={`relative z-10 text-xs sm:text-sm font-medium leading-snug ${
                  toast.tone === 'danger' ? 'text-danger-strong' : 'text-accent-text'
                }`}
              >
                {toast.message}
              </span>
              <X
                aria-hidden="true"
                className="relative z-10 h-3.5 w-3.5 text-ink-muted shrink-0 ml-0.5"
              />
            </button>
          </div>,
          document.body,
        )}
    </div>
  );
}
