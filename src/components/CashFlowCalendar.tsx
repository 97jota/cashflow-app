import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { ChevronDown, ChevronRight, SlidersHorizontal } from 'lucide-react';
import type {
  CashFlowRow,
  CurrencyTotals,
  VariableNoAmountAjuste,
  WholesaleFxRate,
} from '../types';
import {
  DOLLAR_LINKED_INLINE_NOTE,
  DOLLAR_LINKED_TOTAL_NOTE,
  ESTIMATED_PAYMENTS_NOTE,
  formatAmountMaybeEstimated,
  formatDateAR,
  formatRelativeDays,
  formatVariablePaymentsNote,
  getSortedCurrencies,
  getVariableNoAmountType,
  isDollarLinkedAjuste,
  normalizeBondAjuste,
  normalizeSummaryCurrency,
  sortVariableTypes,
} from '../utils/cashflow';
import {
  CalendarFiltersModal,
  type CalendarCurrencyFilter,
} from './CalendarFiltersModal';
import { CompactAmount } from './CompactAmount';
import { DateDetailModal, type CurrencyBreakdown, type DateGroup } from './DateDetailModal';

interface CashFlowCalendarProps {
  rows: CashFlowRow[];
  hasPortfolio: boolean;
  isLoading: boolean;
  availableTickers: string[];
  selectedTickers: string[];
  onChangeSelectedTickers: (tickers: string[]) => void;
  selectedCurrency: CalendarCurrencyFilter;
  onChangeSelectedCurrency: (currency: CalendarCurrencyFilter) => void;
  expandedYears: Set<number>;
  onChangeExpandedYears: Dispatch<SetStateAction<Set<number>>>;
  expandedMonths: Set<string>;
  onChangeExpandedMonths: Dispatch<SetStateAction<Set<string>>>;
  wholesaleFx?: WholesaleFxRate | null;
  onGoToPortfolio?: () => void;
}

const MONTH_NAMES = [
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

interface MonthGroup {
  key: string; // YYYY-MM
  monthIndex: number;
  label: string;
  dates: DateGroup[];
  assetCount: number;
  totals: CurrencyTotals;
  estimatedCurrencies: Record<string, boolean>;
  hasEstimated: boolean;
  hasDollarLinked: boolean;
  variableTypes: VariableNoAmountAjuste[];
  currencies: string[];
  hasSoonPayment: boolean;
}

interface YearGroup {
  year: number;
  months: MonthGroup[];
  dates: DateGroup[];
  totals: CurrencyTotals;
  hasEstimated: boolean;
  hasDollarLinked: boolean;
  variableTypes: VariableNoAmountAjuste[];
}

function formatAssetCount(count: number): string {
  return count === 1 ? '1 activo' : `${count} activos`;
}

function formatYearMeta(monthsCount: number, datesCount: number): string {
  const monthsLabel = monthsCount === 1 ? '1 mes' : `${monthsCount} meses`;
  const datesLabel = datesCount === 1 ? '1 fecha' : `${datesCount} fechas`;
  return `${monthsLabel} · ${datesLabel}`;
}

export function CashFlowCalendar({
  rows,
  hasPortfolio,
  isLoading,
  availableTickers,
  selectedTickers,
  onChangeSelectedTickers,
  selectedCurrency,
  onChangeSelectedCurrency,
  expandedYears,
  onChangeExpandedYears,
  expandedMonths,
  onChangeExpandedMonths,
  wholesaleFx = null,
  onGoToPortfolio,
}: CashFlowCalendarProps) {
  const [isTotalsExpanded, setIsTotalsExpanded] = useState<boolean>(false);
  const [isFiltersOpen, setIsFiltersOpen] = useState<boolean>(false);
  const [selectedDateIso, setSelectedDateIso] = useState<string | null>(null);

  const filteredRows = useMemo(() => {
    const selectedSet = selectedTickers.length > 0 ? new Set(selectedTickers) : null;
    return rows.filter((row) => {
      if (selectedSet && !selectedSet.has(row.ticker)) return false;
      const currency = row.moneda.trim().toUpperCase();
      if (selectedCurrency === 'ARS' && currency !== 'ARS') return false;
      if (selectedCurrency === 'USD_GROUP' && currency !== 'USD' && currency !== 'CCL') {
        return false;
      }
      return true;
    });
  }, [rows, selectedTickers, selectedCurrency]);

  const filteredAssetCount = useMemo(() => {
    const set = new Set<string>();
    for (const row of filteredRows) set.add(row.ticker);
    return set.size;
  }, [filteredRows]);

  const dateGroups = useMemo<DateGroup[]>(() => {
    const groups: DateGroup[] = [];
    const byDate = new Map<string, DateGroup>();
    const varSets = new Map<string, Set<VariableNoAmountAjuste>>();

    for (const row of filteredRows) {
      let group = byDate.get(row.fecha);
      if (!group) {
        group = {
          fecha: row.fecha,
          year: row.year,
          daysUntil: row.daysUntil,
          rows: [],
          byCurrency: {},
          currencies: [],
          estimatedCurrencies: {},
          hasEstimated: false,
          hasDollarLinked: false,
          variableTypes: [],
        };
        byDate.set(row.fecha, group);
        groups.push(group);
      }

      group.rows.push(row);

      const varType = getVariableNoAmountType(row.ajuste);
      if (varType) {
        let varSet = varSets.get(row.fecha);
        if (!varSet) {
          varSet = new Set<VariableNoAmountAjuste>();
          varSets.set(row.fecha, varSet);
        }
        varSet.add(varType);
        continue;
      }

      const entry = group.byCurrency[row.moneda] ?? {
        renta: 0,
        amortizacion: 0,
        total: 0,
      };
      entry.renta += row.renta;
      entry.amortizacion += row.amortizacion;
      entry.total += row.total;
      group.byCurrency[row.moneda] = entry;

      const isDL = isDollarLinkedAjuste(row.ajuste);
      if (isDL) group.hasDollarLinked = true;
      if (isDL || normalizeBondAjuste(row.ajuste) === 'TASA_VARIABLE') {
        group.estimatedCurrencies![row.moneda] = true;
        group.hasEstimated = true;
      }
    }

    for (const group of groups) {
      group.currencies = getSortedCurrencies(
        Object.fromEntries(Object.entries(group.byCurrency).map(([k, v]) => [k, v.total])),
      );
      const varSet = varSets.get(group.fecha);
      if (varSet) {
        group.variableTypes = sortVariableTypes(varSet);
      }
    }

    return groups;
  }, [filteredRows]);

  const yearGroups = useMemo<YearGroup[]>(() => {
    const groups: YearGroup[] = [];
    const monthTickers = new Map<string, Set<string>>();
    const monthVarSets = new Map<string, Set<VariableNoAmountAjuste>>();
    const yearVarSets = new Map<number, Set<VariableNoAmountAjuste>>();

    for (const dateGroup of dateGroups) {
      let currentYear = groups[groups.length - 1];
      if (!currentYear || currentYear.year !== dateGroup.year) {
        currentYear = {
          year: dateGroup.year,
          months: [],
          dates: [],
          totals: {},
          hasEstimated: false,
          hasDollarLinked: false,
          variableTypes: [],
        };
        groups.push(currentYear);
      }
      currentYear.dates.push(dateGroup);

      const monthKey = dateGroup.fecha.slice(0, 7);
      const monthIndex = Number(dateGroup.fecha.slice(5, 7)) - 1;
      let currentMonth = currentYear.months[currentYear.months.length - 1];
      if (!currentMonth || currentMonth.key !== monthKey) {
        currentMonth = {
          key: monthKey,
          monthIndex,
          label: MONTH_NAMES[monthIndex] ?? monthKey,
          dates: [],
          assetCount: 0,
          totals: {},
          estimatedCurrencies: {},
          hasEstimated: false,
          hasDollarLinked: false,
          variableTypes: [],
          currencies: [],
          hasSoonPayment: false,
        };
        currentYear.months.push(currentMonth);
      }

      currentMonth.dates.push(dateGroup);
      if (dateGroup.daysUntil <= 30) {
        currentMonth.hasSoonPayment = true;
      }

      let tickerSet = monthTickers.get(monthKey);
      if (!tickerSet) {
        tickerSet = new Set<string>();
        monthTickers.set(monthKey, tickerSet);
      }
      for (const row of dateGroup.rows) {
        tickerSet.add(row.ticker);
        const varType = getVariableNoAmountType(row.ajuste);
        if (varType) {
          let mSet = monthVarSets.get(monthKey);
          if (!mSet) {
            mSet = new Set<VariableNoAmountAjuste>();
            monthVarSets.set(monthKey, mSet);
          }
          mSet.add(varType);

          let ySet = yearVarSets.get(currentYear.year);
          if (!ySet) {
            ySet = new Set<VariableNoAmountAjuste>();
            yearVarSets.set(currentYear.year, ySet);
          }
          ySet.add(varType);
          continue;
        }

        const unifiedCurrency = normalizeSummaryCurrency(row.moneda);
        currentMonth.totals[unifiedCurrency] =
          (currentMonth.totals[unifiedCurrency] ?? 0) + row.total;
        currentYear.totals[unifiedCurrency] =
          (currentYear.totals[unifiedCurrency] ?? 0) + row.total;

        const isDL = isDollarLinkedAjuste(row.ajuste);
        if (isDL) {
          currentMonth.hasDollarLinked = true;
          currentYear.hasDollarLinked = true;
        }
        if (isDL || normalizeBondAjuste(row.ajuste) === 'TASA_VARIABLE') {
          currentMonth.estimatedCurrencies[unifiedCurrency] = true;
          currentMonth.hasEstimated = true;
          currentYear.hasEstimated = true;
        }
      }
    }

    for (const yearGroup of groups) {
      const ySet = yearVarSets.get(yearGroup.year);
      if (ySet) {
        yearGroup.variableTypes = sortVariableTypes(ySet);
      }
      for (const monthGroup of yearGroup.months) {
        monthGroup.assetCount = monthTickers.get(monthGroup.key)?.size ?? 0;
        monthGroup.currencies = getSortedCurrencies(monthGroup.totals);
        const mSet = monthVarSets.get(monthGroup.key);
        if (mSet) {
          monthGroup.variableTypes = sortVariableTypes(mSet);
        }
      }
    }

    return groups;
  }, [dateGroups]);

  const selectedDateGroup = useMemo(
    () => (selectedDateIso ? dateGroups.find((g) => g.fecha === selectedDateIso) ?? null : null),
    [dateGroups, selectedDateIso],
  );

  const footerTotalsData = useMemo(() => {
    const byCurrency: Record<string, CurrencyBreakdown> = {};
    const estimatedCurrencies: Record<string, boolean> = {};
    const variableTypesSet = new Set<VariableNoAmountAjuste>();
    let hasDollarLinked = false;
    let hasTasaVariable = false;
    for (const row of filteredRows) {
      const varType = getVariableNoAmountType(row.ajuste);
      if (varType) {
        variableTypesSet.add(varType);
        continue;
      }

      const currency = normalizeSummaryCurrency(row.moneda);
      const entry = byCurrency[currency] ?? { renta: 0, amortizacion: 0, total: 0 };
      entry.renta += row.renta;
      entry.amortizacion += row.amortizacion;
      entry.total += row.total;
      byCurrency[currency] = entry;

      const isDL = isDollarLinkedAjuste(row.ajuste);
      const isTV = normalizeBondAjuste(row.ajuste) === 'TASA_VARIABLE';
      if (isDL) hasDollarLinked = true;
      if (isTV) hasTasaVariable = true;
      if (isDL || isTV) {
        estimatedCurrencies[currency] = true;
      }
    }
    return {
      byCurrency,
      estimatedCurrencies,
      variableTypes: sortVariableTypes(variableTypesSet),
      hasDollarLinked,
      hasTasaVariable,
    };
  }, [filteredRows]);

  const footerTotals = footerTotalsData.byCurrency;
  const footerEstimatedCurrencies = footerTotalsData.estimatedCurrencies;
  const footerVariableNote = formatVariablePaymentsNote(footerTotalsData.variableTypes);
  const footerHasDollarLinked = footerTotalsData.hasDollarLinked;
  const footerHasTasaVariable = footerTotalsData.hasTasaVariable;
  const hasAnyFooterNote = Boolean(
    footerVariableNote || footerHasDollarLinked || footerHasTasaVariable,
  );

  const footerCurrencies = getSortedCurrencies(
    Object.fromEntries(Object.entries(footerTotals).map(([k, v]) => [k, v.total])),
  );

  function toggleYear(year: number) {
    onChangeExpandedYears((prev) => {
      const next = new Set(prev);
      if (next.has(year)) {
        next.delete(year);
      } else {
        next.add(year);
      }
      return next;
    });
  }

  function toggleMonth(monthKey: string) {
    onChangeExpandedMonths((prev) => {
      const next = new Set(prev);
      if (next.has(monthKey)) {
        next.delete(monthKey);
      } else {
        next.add(monthKey);
      }
      return next;
    });
  }

  const activeFilterCount = (selectedCurrency !== 'ALL' ? 1 : 0) + selectedTickers.length;
  const isFiltered = activeFilterCount > 0;
  const totalDatesCount = dateGroups.length;
  const showFiltersButton = !isLoading && hasPortfolio && availableTickers.length > 0;

  return (
    <>
      <div className="space-y-4">
        {/* Header & single Filtros trigger */}
        <div className="px-4 sm:px-0 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-ink">Calendario de cobros</h2>
            {!isLoading && hasPortfolio && (
              <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                {totalDatesCount} {totalDatesCount === 1 ? 'fecha' : 'fechas'}
                {filteredRows.length > totalDatesCount && (
                  <>
                    <span aria-hidden="true"> · </span>
                    {filteredRows.length} cobros
                  </>
                )}
                {filteredAssetCount > 0 && (
                  <>
                    <span aria-hidden="true"> · </span>
                    {filteredAssetCount}{' '}
                    {filteredAssetCount === 1 ? 'activo' : 'activos'}
                  </>
                )}
              </p>
            )}
          </div>

          {showFiltersButton && (
            <button
              type="button"
              onClick={() => setIsFiltersOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={isFiltersOpen}
              className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
                isFiltered
                  ? 'border-accent-border bg-accent-soft text-accent-text hover:bg-accent-soft-hover'
                  : 'border-line-input bg-canvas text-ink-button hover:bg-surface-hover hover:border-line-hover'
              }`}
            >
              <SlidersHorizontal aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span>{isFiltered ? `Filtros (${activeFilterCount})` : 'Filtros'}</span>
            </button>
          )}
        </div>

        <div className="rounded-none sm:rounded-2xl bg-canvas border-y sm:border border-line overflow-hidden">
          {/* Body states */}
          {isLoading ? (
            <div className="divide-y divide-line" aria-busy="true">
              {[0, 1, 2, 3, 4].map((idx) => (
                <div key={idx} className="px-4 sm:px-5 py-4 flex items-center justify-between gap-4">
                  <div className="space-y-2 flex-1">
                    <div className="h-4 w-40 rounded bg-skeleton animate-pulse" />
                    <div className="h-3 w-56 rounded bg-skeleton-soft animate-pulse" />
                  </div>
                  <div className="h-4 w-24 rounded bg-skeleton animate-pulse" />
                </div>
              ))}
            </div>
          ) : !hasPortfolio ? (
            <div className="px-4 sm:px-6 py-14 text-center max-w-md mx-auto">
              <p className="text-base font-medium text-ink">Tu calendario está vacío</p>
              <p className="mt-1.5 text-sm text-ink-muted leading-relaxed">
                Agregá bonos u obligaciones negociables en Mi Cartera para ver todos tus cobros
                futuros ordenados por fecha.
              </p>
              {onGoToPortfolio && (
                <button
                  type="button"
                  onClick={onGoToPortfolio}
                  className="mt-5 min-h-[44px] inline-flex items-center justify-center rounded-xl bg-accent hover:bg-accent-hover text-accent-ink font-semibold text-sm px-5 py-2.5 transition-colors cursor-pointer"
                >
                  Ir a Mi Cartera
                </button>
              )}
            </div>
          ) : dateGroups.length === 0 ? (
            <div className="px-4 sm:px-6 py-12 text-center max-w-md mx-auto">
            <p className="text-base font-medium text-ink">
              {isFiltered
                ? 'No hay cobros para los filtros seleccionados'
                : 'Sin pagos futuros pendientes'}
            </p>
            <p className="mt-1.5 text-sm text-ink-muted">
              {isFiltered
                ? 'Probá limpiar o cambiar los filtros para volver a ver el calendario.'
                : 'Los activos en tu cartera no tienen pagos programados a partir de hoy.'}
            </p>
            {isFiltered && (
              <button
                type="button"
                onClick={() => {
                  onChangeSelectedTickers([]);
                  onChangeSelectedCurrency('ALL');
                }}
                className="mt-4 min-h-[44px] px-4 py-2 rounded-xl border border-line-input text-sm font-medium text-ink-button hover:bg-surface-hover transition-colors cursor-pointer"
              >
                Limpiar filtros
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop / Tablet ledger table */}
            <div className="hidden md:block">
              <table className="w-full table-fixed border-collapse text-left">
                <colgroup>
                  <col className="w-[65%]" />
                  <col className="w-[35%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-line text-xs font-medium text-ink-muted">
                    <th scope="col" className="py-3 pl-5 pr-3 font-medium">
                      Fecha
                    </th>
                    <th scope="col" className="py-3 pl-3 pr-5 text-right font-medium">
                      Total a cobrar
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {yearGroups.map((group, idx) => {
                    const isCollapsed = !expandedYears.has(group.year);
                    return (
                      <YearTableSection
                        key={group.year}
                        group={group}
                        showTopGap={idx > 0}
                        isCollapsed={isCollapsed}
                        expandedMonths={expandedMonths}
                        onToggle={() => toggleYear(group.year)}
                        onToggleMonth={toggleMonth}
                        onSelectDate={(fecha) => setSelectedDateIso(fecha)}
                      />
                    );
                  })}
                </tbody>

                <tfoot>
                  <tr aria-hidden="true" className="h-2 bg-canvas">
                    <td colSpan={2} className="p-0" />
                  </tr>
                  <tr className="bg-cal-total-bg border-t-2 border-b border-t-cal-total-border border-b-cal-total-border">
                    <td colSpan={2} className="p-0">
                      <button
                        type="button"
                        onClick={() => setIsTotalsExpanded((prev) => !prev)}
                        aria-expanded={isTotalsExpanded}
                        className="w-full min-h-[48px] px-5 py-3 flex items-center justify-between gap-4 text-left hover:bg-cal-total-hover transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent/60"
                      >
                        <span className="flex items-center gap-2 text-[13px] font-semibold text-cal-total-label">
                          <ChevronDown
                            aria-hidden="true"
                            className={`h-4 w-4 text-cal-total-label shrink-0 transition-transform duration-150 ${
                              isTotalsExpanded ? 'rotate-0' : '-rotate-90'
                            }`}
                          />
                          <span>Total proyectado</span>
                        </span>
                      </button>
                    </td>
                  </tr>

                  {isTotalsExpanded &&
                    footerCurrencies.map((currency, idx) => {
                      const sums = footerTotals[currency];
                      const isCurrencyEstimated = Boolean(footerEstimatedCurrencies[currency]);
                      return (
                        <tr
                          key={currency}
                          className={`bg-cal-total-bg ${
                            idx > 0 ? 'border-t border-cal-total-border/60' : ''
                          }`}
                        >
                          <td className="py-3.5 pl-5 pr-3 align-top">
                            <p className="text-xs font-semibold text-ink-bright">
                              {idx === 0
                                ? isFiltered
                                  ? 'Total filtrado'
                                  : 'Total proyectado'
                                : ''}
                              {footerCurrencies.length > 1 && (
                                <span className="text-ink-muted font-normal">
                                  {idx === 0 ? ` · ${currency}` : currency}
                                </span>
                              )}
                            </p>
                            <p className="mt-0.5 text-xs text-ink-secondary">
                              Renta{' '}
                              <span className="font-mono tabular-nums text-ink">
                                {formatAmountMaybeEstimated(
                                  sums.renta,
                                  isCurrencyEstimated && sums.renta > 0,
                                )}
                              </span>
                              <span aria-hidden="true"> · </span>
                              Amortización{' '}
                              <span className="font-mono tabular-nums text-ink">
                                {formatAmountMaybeEstimated(
                                  sums.amortizacion,
                                  isCurrencyEstimated && sums.amortizacion > 0,
                                )}
                              </span>
                            </p>
                          </td>
                          <td className="py-3.5 pl-3 pr-5 text-right align-top whitespace-nowrap">
                            <CompactAmount
                              value={sums.total}
                              currency={currency}
                              isEstimated={isCurrencyEstimated}
                              align="right"
                              numberClassName="font-mono tabular-nums text-sm font-semibold text-ink"
                              currencyClassName="ml-1 font-sans text-xs font-normal text-ink-muted"
                            />
                          </td>
                        </tr>
                      );
                    })}

                  {isTotalsExpanded && hasAnyFooterNote && (
                    <tr className="bg-cal-total-bg border-t border-cal-total-border/60 border-b border-b-cal-total-border">
                      <td colSpan={2} className="px-5 py-2.5 space-y-0.5 text-[11px]">
                        {footerVariableNote && (
                          <p className="text-warning-strong">{footerVariableNote}</p>
                        )}
                        {footerHasDollarLinked && (
                          <p className="text-ink-secondary">{DOLLAR_LINKED_TOTAL_NOTE}</p>
                        )}
                        {footerHasTasaVariable && (
                          <p className="text-ink-secondary">{ESTIMATED_PAYMENTS_NOTE}</p>
                        )}
                      </td>
                    </tr>
                  )}
                </tfoot>
              </table>
            </div>

            {/* Mobile stacked accordion list */}
            <div className="md:hidden">
              <div>
              {yearGroups.map((group) => {
                const isCollapsed = !expandedYears.has(group.year);
                const yearMeta = formatYearMeta(group.months.length, group.dates.length);

                return (
                  <div
                    key={group.year}
                    className="mt-2 first:mt-0"
                  >
                    <button
                      type="button"
                      onClick={() => toggleYear(group.year)}
                      aria-expanded={!isCollapsed}
                      className="w-full min-h-[54px] bg-surface hover:bg-surface-hover active:bg-surface-hover border-l-4 border-l-cal-year-accent border-y border-line-strong px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent/60"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <ChevronDown
                          aria-hidden="true"
                          className={`h-4 w-4 text-ink-secondary shrink-0 transition-transform duration-150 ${
                            isCollapsed ? '-rotate-90' : 'rotate-0'
                          }`}
                        />
                        <span className="text-base font-bold tracking-tight text-ink tabular-nums truncate">
                          {group.year}
                          <span className="text-xs font-normal tracking-normal text-ink-secondary">
                            <span aria-hidden="true"> · </span>
                            {yearMeta}
                          </span>
                        </span>
                      </span>
                    </button>

                    {!isCollapsed && (
                      <div className="divide-y divide-line">
                        {group.months.map((monthGroup) => {
                          const isMonthExpanded = expandedMonths.has(monthGroup.key);

                          return (
                            <div key={monthGroup.key}>
                              <div
                                role="button"
                                tabIndex={0}
                                onClick={() => toggleMonth(monthGroup.key)}
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    toggleMonth(monthGroup.key);
                                  }
                                }}
                                aria-expanded={isMonthExpanded}
                                className="w-full min-h-[42px] bg-canvas hover:bg-surface-hover/60 active:bg-surface-hover/60 pl-5 pr-4 py-2 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent/60"
                              >
                                <span className="flex items-center gap-2 min-w-0 flex-1">
                                  <ChevronDown
                                    aria-hidden="true"
                                    className={`h-3.5 w-3.5 text-ink-muted shrink-0 transition-transform duration-150 ${
                                      isMonthExpanded ? 'rotate-0' : '-rotate-90'
                                    }`}
                                  />
                                  <span className="min-w-0 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                                    <span className="text-[13px] font-semibold text-ink">
                                      {monthGroup.label}
                                    </span>
                                    <span aria-hidden="true" className="text-ink-dim text-xs">
                                      ·
                                    </span>
                                    <span className="text-xs text-ink-muted whitespace-nowrap">
                                      {formatAssetCount(monthGroup.assetCount)}
                                    </span>
                                  </span>
                                </span>

                                <div className="text-right flex flex-col items-end gap-0.5 shrink-0">
                                  {monthGroup.currencies.map((currency) => (
                                    <p key={currency} className="leading-[1.2] whitespace-nowrap">
                                      <CompactAmount
                                        value={monthGroup.totals[currency]}
                                        currency={currency}
                                        isEstimated={Boolean(
                                          monthGroup.estimatedCurrencies[currency],
                                        )}
                                        align="right"
                                        numberClassName={`font-mono tabular-nums text-[13px] font-semibold ${
                                          monthGroup.hasSoonPayment ? 'text-accent-text' : 'text-ink'
                                        }`}
                                        currencyClassName="ml-1 font-sans text-[11px] font-normal text-ink-muted"
                                      />
                                    </p>
                                  ))}
                                  {monthGroup.variableTypes.length > 0 && (
                                    <p className="text-[10px] leading-tight text-warning-strong text-right">
                                      {formatVariablePaymentsNote(monthGroup.variableTypes)}
                                    </p>
                                  )}
                                  {monthGroup.hasDollarLinked && (
                                    <p className="text-[10px] leading-tight text-ink-muted text-right">
                                      {DOLLAR_LINKED_TOTAL_NOTE}
                                    </p>
                                  )}
                                </div>
                              </div>

                              {isMonthExpanded && (
                                <div className="relative border-t border-line bg-surface/65">
                                  <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute left-[26px] top-0 bottom-0 w-0.5 bg-accent-border"
                                  />
                                  <ul className="divide-y divide-line">
                                  {monthGroup.dates.map((dateGroup) => {
                                    const isSoon = dateGroup.daysUntil <= 30;
                                    const formattedDate = formatDateAR(dateGroup.fecha);

                                    return (
                                      <li key={dateGroup.fecha}>
                                        <div
                                          role="button"
                                          tabIndex={0}
                                          onClick={() => setSelectedDateIso(dateGroup.fecha)}
                                          onKeyDown={(event) => {
                                            if (event.key === 'Enter' || event.key === ' ') {
                                              event.preventDefault();
                                              setSelectedDateIso(dateGroup.fecha);
                                            }
                                          }}
                                          aria-label={`Ver detalle de cobros del ${formattedDate}`}
                                          className="w-full text-left pl-10 pr-4 py-2.5 hover:bg-surface-hover/70 active:bg-surface-hover transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent/60"
                                        >
                                          <div className="flex items-center justify-between gap-3">
                                            <div className="min-w-0 flex-1 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                                              <span className="font-mono tabular-nums text-xs font-medium text-ink">
                                                {formattedDate}
                                              </span>
                                              <span aria-hidden="true" className="text-ink-dim text-[11px]">
                                                ·
                                              </span>
                                              <span className="text-[11px] text-ink-secondary">
                                                {formatAssetCount(dateGroup.rows.length)}
                                              </span>
                                              {isSoon && (
                                                <span className="text-[11px] text-accent-text whitespace-nowrap">
                                                  <span aria-hidden="true">· </span>
                                                  {formatRelativeDays(dateGroup.daysUntil)}
                                                </span>
                                              )}
                                            </div>

                                            <div className="flex items-center gap-1 shrink-0">
                                              <div className="text-right flex flex-col items-end gap-0.5">
                                                {dateGroup.currencies.map((currency) => (
                                                  <p
                                                    key={currency}
                                                    className="leading-[1.2] whitespace-nowrap"
                                                  >
                                                    <CompactAmount
                                                      value={dateGroup.byCurrency[currency].total}
                                                      currency={currency}
                                                      isEstimated={Boolean(
                                                        dateGroup.estimatedCurrencies?.[currency],
                                                      )}
                                                      align="right"
                                                      numberClassName={`font-mono tabular-nums text-xs font-semibold ${
                                                        isSoon ? 'text-accent-text' : 'text-ink'
                                                      }`}
                                                      currencyClassName="ml-1 font-sans text-[10px] font-normal text-ink-muted"
                                                    />
                                                  </p>
                                                ))}
                                                {dateGroup.variableTypes &&
                                                  dateGroup.variableTypes.length > 0 && (
                                                    <p className="text-[10px] leading-tight text-warning-strong text-right">
                                                      {formatVariablePaymentsNote(
                                                        dateGroup.variableTypes,
                                                      )}
                                                    </p>
                                                  )}
                                                {dateGroup.hasDollarLinked && (
                                                  <p className="text-[10px] leading-tight text-ink-muted text-right">
                                                    {DOLLAR_LINKED_INLINE_NOTE}
                                                  </p>
                                                )}
                                              </div>
                                              <ChevronRight
                                                aria-hidden="true"
                                                className="h-3.5 w-3.5 text-ink-dim shrink-0"
                                              />
                                            </div>
                                          </div>
                                        </div>
                                      </li>
                                    );
                                  })}
                                  </ul>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
              </div>

              {/* Mobile collapsible totals footer */}
              <div className="mt-2 bg-cal-total-bg border-t-2 border-b border-t-cal-total-border border-b-cal-total-border">
                <button
                  type="button"
                  onClick={() => setIsTotalsExpanded((prev) => !prev)}
                  aria-expanded={isTotalsExpanded}
                  className="w-full min-h-[48px] bg-cal-total-bg hover:bg-cal-total-hover active:bg-cal-total-hover px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent/60"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <ChevronDown
                      aria-hidden="true"
                      className={`h-4 w-4 text-cal-total-label shrink-0 transition-transform duration-150 ${
                        isTotalsExpanded ? 'rotate-0' : '-rotate-90'
                      }`}
                    />
                    <span className="text-[13px] font-semibold text-cal-total-label truncate">
                      Total proyectado
                    </span>
                  </span>
                </button>

                {isTotalsExpanded && (
                  <div className="border-t border-cal-total-border/60 px-4 py-3.5 space-y-2">
                    {footerCurrencies.map((currency) => {
                      const sums = footerTotals[currency];
                      const isCurrencyEstimated = Boolean(footerEstimatedCurrencies[currency]);
                      return (
                        <div key={currency} className="space-y-0.5">
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="text-xs font-semibold text-ink-bright">
                              {isFiltered ? 'Total filtrado' : 'Total proyectado'}
                              {footerCurrencies.length > 1 ? ` · ${currency}` : ''}
                            </span>
                            <CompactAmount
                              value={sums.total}
                              currency={currency}
                              isEstimated={isCurrencyEstimated}
                              align="right"
                              numberClassName="font-mono tabular-nums text-sm font-semibold text-ink"
                              currencyClassName="ml-1 font-sans text-xs font-normal text-ink-muted"
                            />
                          </div>
                          <p className="text-xs text-ink-secondary">
                            Renta{' '}
                            <span className="font-mono tabular-nums text-ink">
                              {formatAmountMaybeEstimated(
                                sums.renta,
                                isCurrencyEstimated && sums.renta > 0,
                              )}
                            </span>
                            <span aria-hidden="true"> · </span>
                            Amortización{' '}
                            <span className="font-mono tabular-nums text-ink">
                              {formatAmountMaybeEstimated(
                                sums.amortizacion,
                                isCurrencyEstimated && sums.amortizacion > 0,
                              )}
                            </span>
                          </p>
                        </div>
                      );
                    })}
                    {hasAnyFooterNote && (
                      <div className="pt-1 space-y-0.5 text-[11px] leading-snug">
                        {footerVariableNote && (
                          <p className="text-warning-strong">{footerVariableNote}</p>
                        )}
                        {footerHasDollarLinked && (
                          <p className="text-ink-secondary">{DOLLAR_LINKED_TOTAL_NOTE}</p>
                        )}
                        {footerHasTasaVariable && (
                          <p className="text-ink-secondary">{ESTIMATED_PAYMENTS_NOTE}</p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {hasAnyFooterNote && !isTotalsExpanded && (
              <div className="border-t border-line bg-canvas px-4 md:px-5 py-2.5 space-y-0.5 text-[11px] leading-snug">
                {footerVariableNote && (
                  <p className="text-warning-strong">{footerVariableNote}</p>
                )}
                {footerHasDollarLinked && (
                  <p className="text-ink-muted">{DOLLAR_LINKED_TOTAL_NOTE}</p>
                )}
                {footerHasTasaVariable && (
                  <p className="text-ink-muted">{ESTIMATED_PAYMENTS_NOTE}</p>
                )}
              </div>
            )}
          </>
        )}
        </div>
      </div>

      <DateDetailModal
        group={selectedDateGroup}
        wholesaleFx={wholesaleFx}
        onClose={() => setSelectedDateIso(null)}
      />

      <CalendarFiltersModal
        isOpen={isFiltersOpen}
        availableTickers={availableTickers}
        selectedCurrency={selectedCurrency}
        selectedTickers={selectedTickers}
        onApply={(currency, tickers) => {
          onChangeSelectedCurrency(currency);
          onChangeSelectedTickers(tickers);
        }}
        onClose={() => setIsFiltersOpen(false)}
      />
    </>
  );
}

interface YearTableSectionProps {
  group: YearGroup;
  showTopGap: boolean;
  isCollapsed: boolean;
  expandedMonths: Set<string>;
  onToggle: () => void;
  onToggleMonth: (monthKey: string) => void;
  onSelectDate: (fecha: string) => void;
}

function YearTableSection({
  group,
  showTopGap,
  isCollapsed,
  expandedMonths,
  onToggle,
  onToggleMonth,
  onSelectDate,
}: YearTableSectionProps) {
  const yearMeta = formatYearMeta(group.months.length, group.dates.length);

  return (
    <>
      {showTopGap && (
        <tr aria-hidden="true" className="h-2 bg-canvas">
          <td colSpan={2} className="p-0" />
        </tr>
      )}
      <tr className="bg-surface border-y border-line-strong">
        <td colSpan={2} className="p-0 border-l-4 border-l-cal-year-accent">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={!isCollapsed}
            className="w-full min-h-[54px] px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-surface-hover transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent/60"
          >
            <span className="flex items-center gap-2 text-[17px] font-bold tracking-tight text-ink tabular-nums">
              <ChevronDown
                aria-hidden="true"
                className={`h-4 w-4 text-ink-secondary shrink-0 transition-transform duration-150 ${
                  isCollapsed ? '-rotate-90' : 'rotate-0'
                }`}
              />
              <span>
                {group.year}
                <span className="text-xs font-normal tracking-normal text-ink-secondary">
                  <span aria-hidden="true"> · </span>
                  {yearMeta}
                </span>
              </span>
            </span>
          </button>
        </td>
      </tr>

      {!isCollapsed &&
        group.months.map((monthGroup) => {
          const isMonthExpanded = expandedMonths.has(monthGroup.key);

          return (
            <MonthTableRows
              key={monthGroup.key}
              monthGroup={monthGroup}
              isExpanded={isMonthExpanded}
              onToggle={() => onToggleMonth(monthGroup.key)}
              onSelectDate={onSelectDate}
            />
          );
        })}
    </>
  );
}

interface MonthTableRowsProps {
  monthGroup: MonthGroup;
  isExpanded: boolean;
  onToggle: () => void;
  onSelectDate: (fecha: string) => void;
}

function MonthTableRows({
  monthGroup,
  isExpanded,
  onToggle,
  onSelectDate,
}: MonthTableRowsProps) {
  return (
    <>
      <tr
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
        onClick={onToggle}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onToggle();
          }
        }}
        className="bg-canvas border-b border-line hover:bg-surface-hover/60 transition-colors cursor-pointer focus:outline-none focus-visible:bg-surface-hover/60 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent/60"
      >
        <td className="py-2 pl-6 pr-3 align-middle">
          <span className="flex items-center gap-2 min-w-0">
            <ChevronDown
              aria-hidden="true"
              className={`h-3.5 w-3.5 text-ink-muted shrink-0 transition-transform duration-150 ${
                isExpanded ? 'rotate-0' : '-rotate-90'
              }`}
            />
            <span className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 min-w-0">
              <span className="text-[13px] font-semibold text-ink">{monthGroup.label}</span>
              <span aria-hidden="true" className="text-ink-dim text-xs">
                ·
              </span>
              <span className="text-xs text-ink-muted whitespace-nowrap">
                {formatAssetCount(monthGroup.assetCount)}
              </span>
            </span>
          </span>
        </td>

        <td className="py-2 pl-3 pr-5 text-right align-middle">
          <div className="flex flex-col items-end gap-0.5">
            {monthGroup.currencies.map((currency) => (
              <p key={currency} className="leading-[1.2] whitespace-nowrap">
                <CompactAmount
                  value={monthGroup.totals[currency]}
                  currency={currency}
                  isEstimated={Boolean(monthGroup.estimatedCurrencies[currency])}
                  align="right"
                  numberClassName={`font-mono tabular-nums text-[13px] font-semibold ${
                    monthGroup.hasSoonPayment ? 'text-accent-text' : 'text-ink'
                  }`}
                  currencyClassName="ml-1 font-sans text-[11px] font-normal text-ink-muted"
                />
              </p>
            ))}
            {monthGroup.variableTypes.length > 0 && (
              <p className="text-[10px] leading-tight text-warning-strong">
                {formatVariablePaymentsNote(monthGroup.variableTypes)}
              </p>
            )}
            {monthGroup.hasDollarLinked && (
              <p className="text-[10px] leading-tight text-ink-muted">
                {DOLLAR_LINKED_TOTAL_NOTE}
              </p>
            )}
          </div>
        </td>
      </tr>

      {isExpanded &&
        monthGroup.dates.map((dateGroup) => {
          const isSoon = dateGroup.daysUntil <= 30;
          const formattedDate = formatDateAR(dateGroup.fecha);

          return (
            <tr
              key={dateGroup.fecha}
              role="button"
              tabIndex={0}
              aria-label={`Ver detalle de cobros del ${formattedDate}`}
              onClick={() => onSelectDate(dateGroup.fecha)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelectDate(dateGroup.fecha);
                }
              }}
              className="bg-surface/65 border-b border-line hover:bg-surface-hover/70 transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:bg-surface-hover/70 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent/60"
            >
              <td className="relative py-2.5 pl-11 pr-3 align-middle">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-[30px] top-0 bottom-0 w-0.5 bg-accent-border"
                />
                <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                  <span className="font-mono tabular-nums text-xs font-medium text-ink">
                    {formattedDate}
                  </span>
                  <span aria-hidden="true" className="text-ink-dim text-[11px]">
                    ·
                  </span>
                  <span className="text-[11px] text-ink-secondary">
                    {formatAssetCount(dateGroup.rows.length)}
                  </span>
                  {isSoon && (
                    <span className="text-[11px] text-accent-text whitespace-nowrap">
                      <span aria-hidden="true">· </span>
                      {formatRelativeDays(dateGroup.daysUntil)}
                    </span>
                  )}
                </div>
              </td>

              <td className="py-2.5 pl-3 pr-5 text-right align-middle">
                <div className="inline-flex items-center justify-end gap-1.5">
                  <div className="flex flex-col items-end gap-0.5">
                    {dateGroup.currencies.map((currency) => (
                      <p key={currency} className="leading-[1.2] whitespace-nowrap">
                        <CompactAmount
                          value={dateGroup.byCurrency[currency].total}
                          currency={currency}
                          isEstimated={Boolean(dateGroup.estimatedCurrencies?.[currency])}
                          align="right"
                          numberClassName={`font-mono tabular-nums text-xs font-semibold ${
                            isSoon ? 'text-accent-text' : 'text-ink'
                          }`}
                          currencyClassName="ml-1 font-sans text-[10px] font-normal text-ink-muted"
                        />
                      </p>
                    ))}
                    {dateGroup.variableTypes && dateGroup.variableTypes.length > 0 && (
                      <p className="text-[10px] leading-tight text-warning-strong">
                        {formatVariablePaymentsNote(dateGroup.variableTypes)}
                      </p>
                    )}
                    {dateGroup.hasDollarLinked && (
                      <p className="text-[10px] leading-tight text-ink-muted">
                        {DOLLAR_LINKED_INLINE_NOTE}
                      </p>
                    )}
                  </div>
                  <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 text-ink-dim shrink-0" />
                </div>
              </td>
            </tr>
          );
        })}
    </>
  );
}
