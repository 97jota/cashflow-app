import { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { BondsCatalog, PortfolioPosition, WholesaleFxRate } from '../types';
import {
  computeCashFlows,
  DOLLAR_LINKED_INLINE_NOTE,
  DOLLAR_LINKED_TOTAL_NOTE,
  ESTIMATED_PAYMENTS_NOTE,
  formatAmountMaybeEstimated,
  formatDateAR,
  formatMoneyMaybeEstimated,
  formatNominales,
  formatRelativeDays,
  formatWholesaleFxRef,
  getVariablePaymentLabel,
  isDollarLinkedAjuste,
  isVariableNoAmountAjuste,
  normalizeBondAjuste,
} from '../utils/cashflow';
import { AjusteBadge } from './AjusteBadge';

interface AssetCashFlowModalProps {
  position: PortfolioPosition | null;
  catalog: BondsCatalog | null;
  wholesaleFx?: WholesaleFxRate | null;
  onClose: () => void;
}

export function AssetCashFlowModal({
  position,
  catalog,
  wholesaleFx = null,
  onClose,
}: AssetCashFlowModalProps) {
  const pointerDownOnBackdropRef = useRef(false);

  useEffect(() => {
    if (!position) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [position]);

  useEffect(() => {
    if (!position) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [position, onClose]);

  const bond = position && catalog ? catalog.bonos[position.ticker] ?? null : null;

  const rows = useMemo(() => {
    if (!position || !catalog) return [];
    return computeCashFlows([position], catalog, undefined, wholesaleFx?.venta ?? null);
  }, [position, catalog, wholesaleFx]);

  const totals = useMemo(() => {
    let renta = 0;
    let amortizacion = 0;
    let total = 0;
    for (const row of rows) {
      renta += row.renta;
      amortizacion += row.amortizacion;
      total += row.total;
    }
    return { renta, amortizacion, total };
  }, [rows]);

  if (!position) return null;

  const currency = bond?.moneda || 'USD';
  const isVarNoAmount = isVariableNoAmountAjuste(bond?.ajuste);
  const variableLabel = isVarNoAmount ? getVariablePaymentLabel(bond?.ajuste) : null;
  const isDL = isDollarLinkedAjuste(bond?.ajuste);
  const isTasaVariable = normalizeBondAjuste(bond?.ajuste) === 'TASA_VARIABLE';
  const isEstimated = !isVarNoAmount && (isDL || isTasaVariable);
  const fxRefLine = isDL ? formatWholesaleFxRef(wholesaleFx) : null;
  const paymentsLabel = rows.length === 1 ? '1 pago futuro' : `${rows.length} pagos futuros`;

  return createPortal(
    <div
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-[var(--theme-backdrop)] backdrop-blur-sm sm:px-4 sm:py-6"
      onPointerDown={(event) => {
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
        aria-labelledby="asset-cashflow-modal-title"
        className="w-full sm:max-w-lg max-h-[85dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-surface border-t sm:border border-line-strong overflow-hidden shadow-[var(--theme-shadow)]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-line flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="asset-cashflow-modal-title"
                className="font-mono text-xl font-bold tracking-tight text-ink"
              >
                {position.ticker}
              </h2>
              {bond && <AjusteBadge ajuste={bond.ajuste} />}
            </div>
            {bond ? (
              <>
                <p className="mt-0.5 text-xs sm:text-[13px] text-ink-secondary leading-snug">
                  {bond.nombre}
                </p>
                <p className="mt-1.5 text-xs text-ink-muted flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="font-mono font-medium text-ink-bright">{bond.moneda}</span>
                  <span aria-hidden="true">·</span>
                  <span>{bond.tipo}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-ink-bright">
                    {formatNominales(position.nominales)} nom.
                  </span>
                  {rows.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{paymentsLabel}</span>
                    </>
                  )}
                </p>
              </>
            ) : (
              <p className="mt-1 text-xs text-warning">
                Este ticker no está disponible en la base de datos actual.
              </p>
            )}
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

        {/* Future payments list */}
        {rows.length === 0 ? (
          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-12 text-center">
            <p className="text-sm font-medium text-ink">
              {bond ? 'Sin pagos futuros pendientes' : 'Sin flujo disponible'}
            </p>
            <p className="mt-1.5 text-xs text-ink-muted max-w-xs mx-auto leading-relaxed">
              {bond
                ? 'Este activo no registra pagos programados a partir de la fecha de hoy.'
                : 'Actualizá la base de datos para intentar obtener los pagos de este activo.'}
            </p>
          </div>
        ) : (
          <ul
            aria-label={`Pagos futuros de ${position.ticker}`}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-line"
          >
            {rows.map((row) => {
              const isSoon = row.daysUntil <= 30;
              return (
                <li key={row.id} className="px-5 py-3.5 space-y-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 min-w-0">
                      <span className="font-mono tabular-nums text-sm font-semibold text-ink">
                        {formatDateAR(row.fecha)}
                      </span>
                      {isSoon && (
                        <span className="text-xs text-accent-text whitespace-nowrap">
                          <span aria-hidden="true">· </span>
                          {formatRelativeDays(row.daysUntil)}
                        </span>
                      )}
                    </div>

                    {variableLabel ? (
                      <span className="inline-flex items-center rounded-md border border-warning-border bg-warning-bg px-2 py-0.5 text-[11px] font-medium text-warning-strong leading-tight text-right shrink-0">
                        {variableLabel}
                      </span>
                    ) : (
                      <div className="flex flex-col items-end shrink-0 leading-tight">
                        <span
                          className={`font-mono tabular-nums text-sm font-semibold whitespace-nowrap ${
                            isSoon ? 'text-accent-text' : 'text-ink'
                          }`}
                        >
                          {formatMoneyMaybeEstimated(row.total, currency, isEstimated)}
                        </span>
                        {isDL && (
                          <span className="mt-0.5 text-[10px] text-ink-muted">
                            {DOLLAR_LINKED_INLINE_NOTE}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {!variableLabel && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
                      <span>
                        Renta{' '}
                        <span
                          className={`font-mono tabular-nums ${
                            row.renta > 0 ? 'text-ink-bright' : 'text-ink-dim'
                          }`}
                        >
                          {formatAmountMaybeEstimated(row.renta, isEstimated && row.renta > 0)}
                        </span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Amortización{' '}
                        <span
                          className={`font-mono tabular-nums ${
                            row.amortizacion > 0 ? 'text-ink-bright' : 'text-ink-dim'
                          }`}
                        >
                          {formatAmountMaybeEstimated(
                            row.amortizacion,
                            isEstimated && row.amortizacion > 0,
                          )}
                        </span>
                      </span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {/* Fixed footer totals + close button */}
        <div className="border-t border-line-strong bg-surface-alt px-5 py-3.5 space-y-3 shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:pb-3.5">
          {rows.length > 0 && (
            variableLabel ? (
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-ink-bright">Total a cobrar</span>
                <span className="text-xs font-medium text-warning-strong text-right">
                  {variableLabel}
                </span>
              </div>
            ) : (
              <div className="space-y-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-xs font-semibold text-ink-bright">Total a cobrar</span>
                  <span className="font-mono tabular-nums text-base font-bold text-accent-text">
                    {formatMoneyMaybeEstimated(totals.total, currency, isEstimated)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
                  <span>
                    Total Renta{' '}
                    <span className="font-mono tabular-nums text-ink-secondary">
                      {formatMoneyMaybeEstimated(
                        totals.renta,
                        currency,
                        isEstimated && totals.renta > 0,
                      )}
                    </span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Total Amortización{' '}
                    <span className="font-mono tabular-nums text-ink-secondary">
                      {formatMoneyMaybeEstimated(
                        totals.amortizacion,
                        currency,
                        isEstimated && totals.amortizacion > 0,
                      )}
                    </span>
                  </span>
                </div>
                {(isDL || isTasaVariable) && (
                  <div className="pt-1 space-y-0.5">
                    {isDL && (
                      <p className="text-[11px] text-ink-muted leading-snug">
                        {DOLLAR_LINKED_TOTAL_NOTE}
                      </p>
                    )}
                    {isTasaVariable && (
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
            )
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[42px] px-5 py-2 rounded-xl border border-line-input bg-canvas hover:bg-surface-hover text-sm font-medium text-ink-button transition-colors cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
