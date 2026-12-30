import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, X } from 'lucide-react';
import type { CashFlowRow, VariableNoAmountAjuste, WholesaleFxRate } from '../types';
import {
  DOLLAR_LINKED_TOTAL_NOTE,
  formatMoney,
  formatVariablePaymentsNote,
  formatVariableTypesList,
  getVariableNoAmountType,
  isDollarLinkedAjuste,
  normalizeSummaryCurrency,
  sortVariableTypes,
} from '../utils/cashflow';
import { CompactAmount } from './CompactAmount';

type ProjectionGranularity = 'year' | 'month';

interface ProjectionBucket {
  key: string;
  label: string;
  fullLabel: string;
  totalUsd: number;
  totalArs: number;
  unifiedUsd: number;
  count: number;
  hasDollarLinked: boolean;
  variableTypes: VariableNoAmountAjuste[];
}

const SHORT_MONTHS = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

const LONG_MONTHS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

function buildBuckets(
  rows: CashFlowRow[],
  granularity: ProjectionGranularity,
  fxRate: number | null,
): ProjectionBucket[] {
  const map = new Map<string, ProjectionBucket>();
  const variableSets = new Map<string, Set<VariableNoAmountAjuste>>();

  for (const row of rows) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(row.fecha.trim());
    if (!match) continue;

    const varType = getVariableNoAmountType(row.ajuste);
    const normalized = normalizeSummaryCurrency(row.moneda);
    if (!varType && normalized !== 'USD' && normalized !== 'ARS') continue;

    const year = match[1];
    const monthIndex = Number(match[2]) - 1;
    if (monthIndex < 0 || monthIndex > 11) continue;

    const key = granularity === 'year' ? year : `${year}-${match[2]}`;
    let bucket = map.get(key);
    if (!bucket) {
      bucket =
        granularity === 'year'
          ? {
              key,
              label: year,
              fullLabel: `Año ${year}`,
              totalUsd: 0,
              totalArs: 0,
              unifiedUsd: 0,
              count: 0,
              hasDollarLinked: false,
              variableTypes: [],
            }
          : {
              key,
              label: `${SHORT_MONTHS[monthIndex]} ${year.slice(2)}`,
              fullLabel: `${LONG_MONTHS[monthIndex]} ${year}`,
              totalUsd: 0,
              totalArs: 0,
              unifiedUsd: 0,
              count: 0,
              hasDollarLinked: false,
              variableTypes: [],
            };
      map.set(key, bucket);
    }

    if (varType) {
      let varSet = variableSets.get(key);
      if (!varSet) {
        varSet = new Set<VariableNoAmountAjuste>();
        variableSets.set(key, varSet);
      }
      varSet.add(varType);
      bucket.count += 1;
      continue;
    }

    if (normalized === 'USD') {
      bucket.totalUsd += row.total;
      bucket.unifiedUsd += row.total;
    } else {
      bucket.totalArs += row.total;
      if (isDollarLinkedAjuste(row.ajuste)) {
        bucket.hasDollarLinked = true;
      }
      if (fxRate !== null && fxRate > 0) {
        bucket.unifiedUsd += row.total / fxRate;
      }
    }
    bucket.count += 1;
  }

  for (const [key, bucket] of map.entries()) {
    const varSet = variableSets.get(key);
    if (varSet) {
      bucket.variableTypes = sortVariableTypes(varSet);
    }
  }

  return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
}

function ProjectionSelectors({
  granularity,
  onChangeGranularity,
}: {
  granularity: ProjectionGranularity;
  onChangeGranularity: (next: ProjectionGranularity) => void;
}) {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-2"
      onClick={(e) => e.stopPropagation()}
    >
      <div
        role="group"
        aria-label="Agrupación del gráfico"
        className="inline-flex items-center p-0.5 rounded-xl bg-canvas border border-line"
      >
        <button
          type="button"
          aria-pressed={granularity === 'year'}
          onClick={() => onChangeGranularity('year')}
          className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
            granularity === 'year'
              ? 'bg-control-active text-ink'
              : 'text-ink-muted hover:text-ink-bright'
          }`}
        >
          Por año
        </button>
        <button
          type="button"
          aria-pressed={granularity === 'month'}
          onClick={() => onChangeGranularity('month')}
          className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
            granularity === 'month'
              ? 'bg-control-active text-ink'
              : 'text-ink-muted hover:text-ink-bright'
          }`}
        >
          Por mes
        </button>
      </div>
    </div>
  );
}

interface CashFlowProjectionCardProps {
  rows: CashFlowRow[];
  isLoading: boolean;
  mepFx?: WholesaleFxRate | null;
}

export function CashFlowProjectionCard({
  rows,
  isLoading,
  mepFx = null,
}: CashFlowProjectionCardProps) {
  const [granularity, setGranularity] = useState<ProjectionGranularity>('year');
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const pointerDownOnBackdropRef = useRef(false);

  const fxRate =
    mepFx && Number.isFinite(mepFx.venta) && mepFx.venta > 0 ? mepFx.venta : null;

  const buckets = useMemo(
    () => buildBuckets(rows, granularity, fxRate),
    [rows, granularity, fxRate],
  );

  const maxUnifiedUsd = useMemo(() => {
    let max = 0;
    for (const bucket of buckets) {
      if (bucket.unifiedUsd > max) max = bucket.unifiedUsd;
    }
    return max;
  }, [buckets]);

  const { grandTotalUsd, grandTotalArs, grandHasDollarLinked, grandVariableTypes } = useMemo(() => {
    let usd = 0;
    let ars = 0;
    let hasDL = false;
    const varSet = new Set<VariableNoAmountAjuste>();
    for (const bucket of buckets) {
      usd += bucket.totalUsd;
      ars += bucket.totalArs;
      if (bucket.hasDollarLinked) hasDL = true;
      for (const code of bucket.variableTypes) varSet.add(code);
    }
    return {
      grandTotalUsd: usd,
      grandTotalArs: ars,
      grandHasDollarLinked: hasDL,
      grandVariableTypes: sortVariableTypes(varSet),
    };
  }, [buckets]);

  const activeBucket = useMemo(() => {
    if (buckets.length === 0) return null;
    if (selectedKey) {
      const found = buckets.find((b) => b.key === selectedKey);
      if (found) return found;
    }
    return buckets[0];
  }, [buckets, selectedKey]);

  // Reset selected bar when granularity changes so readout always stays fresh.
  useEffect(() => {
    setSelectedKey(null);
  }, [granularity]);

  // Lock body scroll while expanded modal is open.
  useEffect(() => {
    if (!isModalOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isModalOpen]);

  // Close expanded modal on Escape.
  useEffect(() => {
    if (!isModalOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsModalOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isModalOpen]);

  if (isLoading) {
    return (
      <section
        aria-label="Proyección de cobros"
        aria-busy="true"
        className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="h-4 w-36 rounded bg-skeleton animate-pulse" />
          <div className="h-3.5 w-24 rounded bg-skeleton-soft animate-pulse" />
        </div>
        <div className="h-[152px] rounded-xl bg-skeleton-soft/60 animate-pulse" />
      </section>
    );
  }

  const hasData = buckets.length > 0 && maxUnifiedUsd > 0;
  const hasUsd = grandTotalUsd > 0;
  const hasArs = grandTotalArs > 0;
  const grandVariableNote = formatVariablePaymentsNote(grandVariableTypes);
  const formattedFxRate =
    fxRate !== null
      ? new Intl.NumberFormat('es-AR', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }).format(fxRate)
      : null;
  const fxNote = hasArs
    ? formattedFxRate
      ? `Gráfico unificado en USD (TC MEP: $${formattedFxRate})`
      : 'TC MEP no disponible: las barras solo reflejan cobros en USD.'
    : null;
  const emptyChartMessage = grandVariableNote
    ? `Solo tenés pagos variables (${formatVariableTypesList(grandVariableTypes)}) sin monto fijo proyectado.`
    : 'Sin cobros proyectados';

  const shouldScrollPreview = granularity === 'month' || buckets.length > 7;
  const shouldScrollExpanded = granularity === 'month' || buckets.length > 8;

  return (
    <>
      <section
        aria-labelledby="projection-chart-title"
        className="rounded-2xl bg-surface border border-line overflow-hidden"
      >
        <div className="px-4 sm:px-5 pt-4 pb-3 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h3 id="projection-chart-title" className="text-sm font-semibold text-ink">
              Proyección de cobros
            </h3>
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              aria-label="Ampliar gráfico de proyección de cobros"
              className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-accent-text transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Tocar para ampliar</span>
              <Maximize2 aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </div>

          <ProjectionSelectors
            granularity={granularity}
            onChangeGranularity={setGranularity}
          />
        </div>

        {/* Clickable compact chart preview (140–160px tall) */}
        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          aria-label="Abrir vista ampliada del gráfico de cobros futuros"
          className="w-full px-4 sm:px-5 pb-4 pt-1 text-left hover:bg-surface-hover/40 active:bg-surface-hover/70 transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent/60"
        >
          {!hasData ? (
            <div className="h-[144px] rounded-xl border border-dashed border-line bg-canvas/50 flex items-center justify-center px-4 text-center">
              <p className="text-xs text-ink-muted">{emptyChartMessage}</p>
            </div>
          ) : (
            <div className="h-[152px] rounded-xl bg-surface-alt border border-line px-3 pt-4 pb-2.5 flex flex-col">
              <div className="relative flex-1 min-h-0 flex">
                {/* Subtle horizontal gridlines */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 bottom-5 flex flex-col justify-between"
                >
                  <div className="border-t border-dashed border-line" />
                  <div className="border-t border-dashed border-line" />
                  <div className="border-t border-line" />
                </div>

                <div
                  className={`relative flex-1 min-w-0 flex items-end gap-2 ${
                    shouldScrollPreview ? 'overflow-x-auto pb-0.5' : ''
                  }`}
                >
                  {buckets.map((bucket) => {
                    const heightPct = (bucket.unifiedUsd / maxUnifiedUsd) * 100;
                    return (
                      <div
                        key={bucket.key}
                        className={`h-full flex flex-col justify-end items-center ${
                          shouldScrollPreview ? 'w-11 shrink-0' : 'flex-1 min-w-0'
                        }`}
                      >
                        <div className="w-full flex-1 min-h-0 flex items-end justify-center px-0.5">
                          <span
                            aria-hidden="true"
                            className="w-full max-w-[36px] rounded-t-md bg-accent transition-all duration-300"
                            style={{
                              height: `${bucket.unifiedUsd > 0 ? Math.max(heightPct, 4) : 0}%`,
                            }}
                          />
                        </div>
                        <span className="mt-1.5 h-3.5 text-[10px] leading-none font-mono tabular-nums text-ink-muted whitespace-nowrap">
                          {bucket.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
          {hasData && (fxNote || grandVariableNote || grandHasDollarLinked) && (
            <div className="mt-2 space-y-0.5 text-[11px] leading-snug">
              {grandVariableNote && <p className="text-warning-strong">{grandVariableNote}</p>}
              {grandHasDollarLinked && (
                <p className="text-ink-muted">{DOLLAR_LINKED_TOTAL_NOTE}</p>
              )}
              {fxNote && <p className="text-ink-muted">{fxNote}</p>}
            </div>
          )}
        </button>
      </section>

      {/* Expanded modal */}
      {isModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-[var(--theme-backdrop)] backdrop-blur-sm sm:px-4 sm:py-6"
            onPointerDownCapture={(event) => {
              if (document.querySelector('[data-compact-amount-popover="true"]')) {
                pointerDownOnBackdropRef.current = false;
                return;
              }
              pointerDownOnBackdropRef.current = event.target === event.currentTarget;
            }}
            onClick={(event) => {
              if (pointerDownOnBackdropRef.current && event.target === event.currentTarget) {
                setIsModalOpen(false);
              }
              pointerDownOnBackdropRef.current = false;
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="projection-modal-title"
              className="w-full sm:max-w-3xl h-[88dvh] sm:h-auto sm:max-h-[86dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-surface border-t sm:border border-line-strong overflow-hidden shadow-[var(--theme-shadow)]"
            >
              {/* Modal header */}
              <div className="px-5 py-4 border-b border-line flex items-start justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h2
                    id="projection-modal-title"
                    className="text-base font-semibold text-ink"
                  >
                    Proyección de cobros
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-muted flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                    {hasData ? (
                      <>
                        <span>Total acumulado:</span>
                        {(hasUsd || !hasArs) && (
                          <CompactAmount
                            value={grandTotalUsd}
                            currency="USD"
                            numberClassName="font-mono tabular-nums font-medium text-ink-bright"
                            currencyClassName="ml-1 font-sans text-[11px] font-normal text-ink-muted"
                          />
                        )}
                        {hasUsd && hasArs && <span aria-hidden="true">·</span>}
                        {hasArs && (
                          <CompactAmount
                            value={grandTotalArs}
                            currency="ARS"
                            numberClassName="font-mono tabular-nums font-medium text-ink-bright"
                            currencyClassName="ml-1 font-sans text-[11px] font-normal text-ink-muted"
                          />
                        )}
                        {grandVariableNote && (
                          <span className="text-[11px] text-warning-strong">
                            {grandVariableNote}
                          </span>
                        )}
                      </>
                    ) : (
                      'Solo pagos futuros de tu cartera actual'
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  aria-label="Cerrar gráfico ampliado"
                  className="min-h-[44px] min-w-[44px] -my-2 -mr-2 inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Selectors */}
              <div className="px-5 py-3.5 border-b border-line bg-surface-alt shrink-0">
                <ProjectionSelectors
                  granularity={granularity}
                  onChangeGranularity={setGranularity}
                />
              </div>

              {/* Expanded chart body */}
              <div className="flex-1 min-h-0 flex flex-col p-5 gap-4 overflow-y-auto overscroll-contain">
                {!hasData ? (
                  <div className="flex-1 min-h-[240px] rounded-xl border border-dashed border-line bg-canvas/50 flex items-center justify-center px-6 text-center">
                    <p className="text-sm text-ink-muted">{emptyChartMessage}</p>
                  </div>
                ) : (
                  <>
                    {/* Clear interactive readout / tooltip bar */}
                    {activeBucket && (
                      <div
                        role="status"
                        aria-live="polite"
                        className="rounded-xl border border-accent-border bg-accent-soft px-4 py-3 flex items-center justify-between gap-4 shrink-0"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span className="text-sm font-semibold text-ink">
                              {activeBucket.fullLabel}
                            </span>
                            <span className="text-xs text-ink-muted tabular-nums">
                              {activeBucket.count}{' '}
                              {activeBucket.count === 1 ? 'cobro' : 'cobros'}
                            </span>
                          </div>
                          {(activeBucket.variableTypes.length > 0 ||
                            activeBucket.hasDollarLinked) && (
                            <div className="mt-1 space-y-0.5 text-[11px] leading-snug">
                              {activeBucket.variableTypes.length > 0 && (
                                <p className="text-warning-strong">
                                  {formatVariablePaymentsNote(activeBucket.variableTypes)}
                                </p>
                              )}
                              {activeBucket.hasDollarLinked && (
                                <p className="text-ink-muted">{DOLLAR_LINKED_TOTAL_NOTE}</p>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-col items-end gap-0.5 shrink-0">
                          {activeBucket.totalUsd === 0 &&
                          activeBucket.totalArs === 0 &&
                          activeBucket.variableTypes.length > 0 ? (
                            <span className="text-xs font-medium text-warning-strong text-right">
                              Solo pagos variables
                            </span>
                          ) : (
                            <>
                              {(activeBucket.totalUsd > 0 || activeBucket.totalArs === 0) && (
                                <CompactAmount
                                  value={activeBucket.totalUsd}
                                  currency="USD"
                                  align="right"
                                  numberClassName="font-mono tabular-nums text-base font-bold text-accent-text"
                                  currencyClassName="ml-1 font-sans text-xs font-normal text-ink-muted"
                                />
                              )}
                              {activeBucket.totalArs > 0 && (
                                <CompactAmount
                                  value={activeBucket.totalArs}
                                  currency="ARS"
                                  align="right"
                                  numberClassName="font-mono tabular-nums text-base font-bold text-accent-text"
                                  currencyClassName="ml-1 font-sans text-xs font-normal text-ink-muted"
                                />
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Larger scrollable bar chart (unified in USD) */}
                    <div className="h-[290px] sm:h-[320px] shrink-0 rounded-xl bg-surface-alt border border-line px-3 sm:px-4 pt-5 pb-3 flex">
                      <div className="relative flex-1 min-w-0 flex">
                        {/* Gridlines */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 top-0 bottom-7 flex flex-col justify-between"
                        >
                          <div className="border-t border-dashed border-line" />
                          <div className="border-t border-dashed border-line" />
                          <div className="border-t border-line-strong" />
                        </div>

                        <div
                          className={`relative flex-1 min-w-0 flex items-end gap-2.5 sm:gap-3 ${
                            shouldScrollExpanded
                              ? 'overflow-x-auto overscroll-x-contain pb-1'
                              : ''
                          }`}
                        >
                          {buckets.map((bucket) => {
                            const heightPct = (bucket.unifiedUsd / maxUnifiedUsd) * 100;
                            const isActive = activeBucket?.key === bucket.key;
                            const ariaParts: string[] = [];
                            if (bucket.totalUsd > 0) {
                              ariaParts.push(formatMoney(bucket.totalUsd, 'USD'));
                            }
                            if (bucket.totalArs > 0) {
                              ariaParts.push(formatMoney(bucket.totalArs, 'ARS'));
                            }
                            const bucketVariableNote = formatVariablePaymentsNote(
                              bucket.variableTypes,
                            );
                            if (bucketVariableNote) {
                              ariaParts.push(bucketVariableNote);
                            }
                            return (
                              <button
                                key={bucket.key}
                                type="button"
                                onClick={() => setSelectedKey(bucket.key)}
                                onMouseEnter={() => setSelectedKey(bucket.key)}
                                onFocus={() => setSelectedKey(bucket.key)}
                                aria-label={`${bucket.fullLabel}: ${ariaParts.join(' y ')}`}
                                aria-pressed={isActive}
                                className={`h-full flex flex-col justify-end items-center group cursor-pointer focus:outline-none ${
                                  shouldScrollExpanded ? 'w-14 sm:w-16 shrink-0' : 'flex-1 min-w-0'
                                }`}
                              >
                                <div className="w-full flex-1 min-h-0 flex items-end justify-center px-1">
                                  <span
                                    className={`w-full max-w-[48px] rounded-t-lg transition-all duration-200 ${
                                      isActive
                                        ? 'bg-accent-hover ring-2 ring-accent/40'
                                        : 'bg-accent/85 group-hover:bg-accent'
                                    }`}
                                    style={{
                                      height: `${bucket.unifiedUsd > 0 ? Math.max(heightPct, 4) : 0}%`,
                                    }}
                                  />
                                </div>

                                <span
                                  className={`mt-2 h-5 text-[11px] leading-none font-mono tabular-nums whitespace-nowrap transition-colors ${
                                    isActive
                                      ? 'text-ink font-semibold'
                                      : 'text-ink-muted group-hover:text-ink-bright'
                                  }`}
                                >
                                  {bucket.label}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {(fxNote || grandVariableNote || grandHasDollarLinked || shouldScrollExpanded) && (
                      <div className="space-y-1 text-[11px] text-ink-muted text-center shrink-0">
                        {grandVariableNote && (
                          <p className="text-warning-strong">{grandVariableNote}</p>
                        )}
                        {grandHasDollarLinked && <p>{DOLLAR_LINKED_TOTAL_NOTE}</p>}
                        {fxNote && <p>{fxNote}</p>}
                        {shouldScrollExpanded && (
                          <p>
                            Deslizá horizontalmente para ver todos los períodos · Tocá una barra
                            para ver el detalle.
                          </p>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Footer */}
              <div className="px-5 py-3 border-t border-line bg-surface flex justify-end shrink-0 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="w-full sm:w-auto min-h-[44px] px-5 py-2 rounded-xl border border-line-input bg-canvas hover:bg-surface-hover text-sm font-medium text-ink-button transition-colors cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
