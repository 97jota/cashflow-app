import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { CashFlowRow, VariableNoAmountAjuste, WholesaleFxRate } from '../types';
import {
  DOLLAR_LINKED_INLINE_NOTE,
  DOLLAR_LINKED_TOTAL_NOTE,
  ESTIMATED_PAYMENTS_NOTE,
  formatDateAR,
  formatNominales,
  formatRelativeDays,
  formatVariablePaymentsNote,
  formatWholesaleFxRef,
  getVariablePaymentLabel,
  isDollarLinkedAjuste,
  isVariableNoAmountAjuste,
  normalizeBondAjuste,
} from '../utils/cashflow';
import {
  AjusteBadge,
  resolveAjusteBadgeCode,
  type AjusteBadgeCode,
} from './AjusteBadge';
import { CompactAmount } from './CompactAmount';

export interface CurrencyBreakdown {
  renta: number;
  amortizacion: number;
  total: number;
}

export interface DateGroup {
  fecha: string;
  year: number;
  daysUntil: number;
  rows: CashFlowRow[];
  byCurrency: Record<string, CurrencyBreakdown>;
  currencies: string[];
  estimatedCurrencies?: Record<string, boolean>;
  hasEstimated?: boolean;
  hasDollarLinked?: boolean;
  variableTypes?: VariableNoAmountAjuste[];
}

interface DateDetailModalProps {
  group: DateGroup | null;
  wholesaleFx?: WholesaleFxRate | null;
  onClose: () => void;
}

export function DateDetailModal({ group, wholesaleFx = null, onClose }: DateDetailModalProps) {
  const pointerDownOnBackdropRef = useRef(false);

  useEffect(() => {
    if (!group) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [group]);

  useEffect(() => {
    if (!group) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [group, onClose]);

  if (!group) return null;

  const isSoon = group.daysUntil <= 30;
  const formattedDate = formatDateAR(group.fecha);
  const hasDollarLinked =
    Boolean(group.hasDollarLinked) || group.rows.some((row) => isDollarLinkedAjuste(row.ajuste));
  const hasTasaVariable = group.rows.some(
    (row) => normalizeBondAjuste(row.ajuste) === 'TASA_VARIABLE',
  );
  const variableTypes = group.variableTypes ?? [];
  const variableNote = formatVariablePaymentsNote(variableTypes);
  const fxRefLine = hasDollarLinked ? formatWholesaleFxRef(wholesaleFx) : null;
  const assetCountLabel =
    group.rows.length === 1 ? '1 activo' : `${group.rows.length} activos`;

  const dayAjusteMap = new Map<AjusteBadgeCode, string>();
  for (const row of group.rows) {
    const code = resolveAjusteBadgeCode(row.ajuste);
    if (code && row.ajuste && !dayAjusteMap.has(code)) {
      dayAjusteMap.set(code, row.ajuste);
    }
  }
  const dayAjusteEntries = Array.from(dayAjusteMap.entries());

  return createPortal(
    <div
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-[var(--theme-backdrop)] backdrop-blur-sm sm:px-4 sm:py-6"
      onPointerDownCapture={(event) => {
        if (document.querySelector('[data-ajuste-popover="true"]')) {
          pointerDownOnBackdropRef.current = false;
          return;
        }
        pointerDownOnBackdropRef.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pointerDownOnBackdropRef.current && event.target === event.currentTarget) {
          onClose();
        }
        pointerDownOnBackdropRef.current = false;
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="date-detail-modal-title"
        className="w-full sm:max-w-lg max-h-[85dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-surface border-t sm:border border-line-strong overflow-hidden shadow-[var(--theme-shadow)]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-line flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="date-detail-modal-title"
              className="text-base font-semibold text-ink tabular-nums"
            >
              Cobros del {formattedDate}
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              <span className={isSoon ? 'text-accent-text' : 'text-ink-secondary'}>
                {formatRelativeDays(group.daysUntil)}
              </span>
              <span aria-hidden="true"> · </span>
              <span>{assetCountLabel}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle"
            className="min-h-[44px] min-w-[44px] -my-2 -mr-2 inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Standalone day total card */}
        <div className="mx-5 mt-4 rounded-xl border border-accent-border bg-accent-soft p-4 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-ink-secondary">Total del día</p>
              <div className="mt-1.5 space-y-1.5">
                {group.currencies.length > 0 ? (
                  group.currencies.map((currency) => {
                    const sums = group.byCurrency[currency];
                    const isCurrencyEstimated = Boolean(group.estimatedCurrencies?.[currency]);
                    return (
                      <div key={currency} className="leading-tight">
                        <CompactAmount
                          value={sums.total}
                          currency={currency}
                          isEstimated={isCurrencyEstimated}
                          numberClassName="font-mono tabular-nums text-xl font-semibold text-accent-text"
                          currencyClassName="ml-1.5 font-sans text-xs font-normal text-ink-muted"
                        />
                      </div>
                    );
                  })
                ) : (
                  <p className="text-sm font-medium text-warning-strong">
                    Sin monto fijo calculado
                  </p>
                )}
              </div>
            </div>

            {dayAjusteEntries.length > 0 && (
              <div className="flex flex-wrap justify-end gap-1.5 pt-0.5 shrink-0 max-w-[42%]">
                {dayAjusteEntries.map(([code, rawAjuste]) => (
                  <AjusteBadge key={code} ajuste={rawAjuste} />
                ))}
              </div>
            )}
          </div>
          {(variableNote || hasDollarLinked || hasTasaVariable) && (
            <div className="mt-2.5 space-y-0.5">
              {variableNote && (
                <p className="text-[11px] text-warning-strong leading-snug">{variableNote}</p>
              )}
              {hasDollarLinked && (
                <p className="text-[11px] text-ink-muted leading-snug">
                  {DOLLAR_LINKED_TOTAL_NOTE}
                </p>
              )}
              {hasTasaVariable && (
                <p className="text-[11px] text-ink-muted leading-snug">
                  {ESTIMATED_PAYMENTS_NOTE}
                </p>
              )}
              {fxRefLine && (
                <p className="text-[11px] text-ink-muted leading-snug tabular-nums">
                  {fxRefLine}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Separated asset list heading */}
        <div className="mt-4 px-5 pb-1.5 shrink-0">
          <h3 className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Detalle por activo
          </h3>
        </div>

        {/* Per-asset breakdown */}
        <ul
          aria-label="Detalle por activo"
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-line"
        >
          {group.rows.map((row) => {
            const isVarNoAmount = isVariableNoAmountAjuste(row.ajuste);
            const variableLabel = isVarNoAmount ? getVariablePaymentLabel(row.ajuste) : null;
            const isDL = isDollarLinkedAjuste(row.ajuste);
            const isRowEstimated =
              !isVarNoAmount && (isDL || normalizeBondAjuste(row.ajuste) === 'TASA_VARIABLE');
            const nominalesLabel =
              row.nominales === 1
                ? '1 nominal'
                : `${formatNominales(row.nominales)} nominales`;
            return (
              <li key={row.id} className="px-5 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                      <span className="font-mono text-sm font-semibold text-ink">
                        {row.ticker}
                      </span>
                      <span className="font-mono text-xs text-ink-bright">{row.moneda}</span>
                      <span aria-hidden="true" className="text-xs text-ink-dim">
                        ·
                      </span>
                      <span className="text-xs text-ink-muted">{row.tipo}</span>
                    </div>
                    {row.nombre && row.nombre !== row.ticker && (
                      <p className="mt-0.5 text-xs text-ink-secondary leading-snug">
                        {row.nombre}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-ink-muted tabular-nums">{nominalesLabel}</p>
                  </div>

                  <div className="shrink-0 text-right leading-tight pt-0.5 max-w-[52%]">
                    {variableLabel ? (
                      <span className="inline-flex items-center rounded-md border border-warning-border bg-warning-bg px-2 py-1 text-[11px] font-medium text-warning-strong leading-tight text-right">
                        {variableLabel}
                      </span>
                    ) : (
                      <div className="flex flex-col items-end gap-0.5">
                        <CompactAmount
                          value={row.total}
                          currency={row.moneda}
                          isEstimated={isRowEstimated}
                          align="right"
                          numberClassName="font-mono tabular-nums text-sm font-semibold text-ink"
                          currencyClassName="ml-1 font-sans text-[11px] font-normal text-ink-muted"
                        />
                        {isDL && (
                          <span className="text-[10px] text-ink-muted leading-tight">
                            {DOLLAR_LINKED_INLINE_NOTE}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-line bg-surface flex justify-end shrink-0 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto min-h-[44px] px-5 py-2 rounded-xl border border-line-input bg-canvas hover:bg-surface-hover text-sm font-medium text-ink-button transition-colors cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
