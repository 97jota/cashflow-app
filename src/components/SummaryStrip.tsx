import { ChevronRight } from 'lucide-react';
import type { CurrencyTotals, PortfolioSummary, VariableNoAmountAjuste } from '../types';
import {
  DOLLAR_LINKED_TOTAL_NOTE,
  formatDateAR,
  formatMonthYearAR,
  formatRelativeDays,
  formatVariablePaymentsNote,
  formatVariableTypesList,
  getSortedCurrencies,
  normalizeSummaryCurrency,
} from '../utils/cashflow';
import { CompactAmount } from './CompactAmount';

interface SummaryStripProps {
  summary: PortfolioSummary;
  hasPortfolio: boolean;
  isLoading: boolean;
  primaryCurrency: string;
  onOpenNextPayment?: () => void;
}

function CurrencyStack({
  totals,
  emptyCurrency,
  numberClassName,
  variableTypes,
}: {
  totals: CurrencyTotals;
  emptyCurrency: string;
  numberClassName: string;
  variableTypes: VariableNoAmountAjuste[];
}) {
  const currencies = getSortedCurrencies(totals);
  const currencyClassName = 'ml-1.5 font-sans text-xs font-normal text-ink-muted';
  const variableNote = formatVariablePaymentsNote(variableTypes);

  if (currencies.length === 0) {
    if (variableNote) {
      return (
        <p className="text-sm font-medium text-warning-strong leading-snug">
          Pagos variables ({formatVariableTypesList(variableTypes)})
        </p>
      );
    }
    return (
      <p className="leading-tight">
        <CompactAmount
          value={0}
          currency={emptyCurrency}
          numberClassName={numberClassName}
          currencyClassName={currencyClassName}
        />
      </p>
    );
  }

  return (
    <div className="space-y-1">
      {currencies.map((currency) => (
        <p key={currency} className="leading-tight">
          <CompactAmount
            value={totals[currency]}
            currency={currency}
            numberClassName={numberClassName}
            currencyClassName={currencyClassName}
          />
        </p>
      ))}
    </div>
  );
}

function SummaryNotes({
  variableTypes,
  hasDollarLinked,
  hideVariableNote = false,
}: {
  variableTypes: VariableNoAmountAjuste[];
  hasDollarLinked: boolean;
  hideVariableNote?: boolean;
}) {
  const variableNote = hideVariableNote ? null : formatVariablePaymentsNote(variableTypes);
  if (!variableNote && !hasDollarLinked) return null;

  return (
    <div className="mt-1 space-y-0.5 text-[11px] leading-snug">
      {variableNote && <p className="text-warning-strong">{variableNote}</p>}
      {hasDollarLinked && <p className="text-ink-muted">{DOLLAR_LINKED_TOTAL_NOTE}</p>}
    </div>
  );
}

export function SummaryStrip({
  summary,
  hasPortfolio,
  isLoading,
  primaryCurrency,
  onOpenNextPayment,
}: SummaryStripProps) {
  const has30DayCash = summary.countNext30Days > 0;
  const hasFutureCash = summary.countAllFuture > 0;
  const normalizedEmptyCurrency = normalizeSummaryCurrency(primaryCurrency);

  const has30DayCurrencies = getSortedCurrencies(summary.totalsNext30Days).length > 0;
  const hasFutureCurrencies = getSortedCurrencies(summary.totalsAllFuture).length > 0;

  if (isLoading) {
    return (
      <section
        id="resumen"
        aria-label="Resumen de cobros"
        className="scroll-mt-20 rounded-2xl bg-surface border border-line overflow-hidden grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-line"
      >
        {[0, 1, 2].map((idx) => (
          <div key={idx} className="px-4 sm:px-5 py-4 sm:py-5 space-y-2.5">
            <div className="h-3.5 w-32 rounded bg-skeleton animate-pulse" />
            <div className="h-7 w-40 rounded bg-skeleton animate-pulse" />
            <div className="h-3.5 w-36 rounded bg-skeleton-soft animate-pulse" />
          </div>
        ))}
      </section>
    );
  }

  const nextPaymentCurrencies = getSortedCurrencies(summary.nextPaymentTotals);
  const nextAssetsCount = summary.nextPaymentTickers.length;
  const nextAssetsLabel = nextAssetsCount === 1 ? '1 activo' : `${nextAssetsCount} activos`;
  const formattedNextDate = summary.nextPaymentDate ? formatDateAR(summary.nextPaymentDate) : null;
  const canOpenNextPayment = Boolean(formattedNextDate && onOpenNextPayment);

  const nextPaymentContent = (
    <div className="min-w-0 flex-1 flex flex-col justify-between h-full">
      <p className="text-[13px] font-medium text-ink-secondary">Próximo cobro</p>
      <div className="mt-1.5">
        <p
          className={`font-mono tabular-nums text-xl sm:text-[22px] leading-tight font-semibold ${
            formattedNextDate ? 'text-ink' : 'text-ink-dim'
          }`}
        >
          {formattedNextDate ?? '—'}
        </p>
      </div>
      <div className="mt-1.5 text-xs text-ink-muted flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
        {formattedNextDate && summary.nextPaymentDays !== null ? (
          <>
            <span className={summary.nextPaymentDays <= 30 ? 'text-accent-text' : 'text-ink-secondary'}>
              {formatRelativeDays(summary.nextPaymentDays)}
            </span>
            <span aria-hidden="true">·</span>
            <span>{nextAssetsLabel}</span>
            {nextPaymentCurrencies.map((currency) => (
              <span key={currency} className="inline-flex items-center gap-x-1.5">
                <span aria-hidden="true">·</span>
                <CompactAmount
                  value={summary.nextPaymentTotals[currency]}
                  currency={currency}
                  numberClassName="font-mono tabular-nums text-xs font-medium text-ink-bright"
                  currencyClassName="ml-1 font-sans text-[11px] font-normal text-ink-muted"
                />
              </span>
            ))}
          </>
        ) : (
          <span>Sin fecha próxima</span>
        )}
      </div>
      {formattedNextDate && (
        <SummaryNotes
          variableTypes={summary.nextPaymentVariableTypes}
          hasDollarLinked={summary.nextPaymentHasDollarLinked}
        />
      )}
    </div>
  );

  return (
    <section
      id="resumen"
      aria-label="Resumen de cobros"
      className="scroll-mt-20 rounded-2xl bg-surface border border-line overflow-hidden grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-line"
    >
      {/* 1. Próximo cobro (interactive when a date exists) */}
      {canOpenNextPayment && formattedNextDate ? (
        <div
          role="button"
          tabIndex={0}
          onClick={onOpenNextPayment}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenNextPayment?.();
            }
          }}
          aria-label={`Ver detalle de cobros del ${formattedNextDate}`}
          className="w-full text-left px-4 sm:px-5 py-4 sm:py-5 flex items-center justify-between gap-3 hover:bg-surface-hover/70 active:bg-surface-hover transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent/60"
        >
          {nextPaymentContent}
          <ChevronRight aria-hidden="true" className="h-4 w-4 text-ink-muted shrink-0" />
        </div>
      ) : (
        <div className="px-4 sm:px-5 py-4 sm:py-5 flex items-center">{nextPaymentContent}</div>
      )}

      {/* 2. Próximos 30 días */}
      <div className="px-4 sm:px-5 py-4 sm:py-5 flex flex-col justify-between">
        <p className="text-[13px] font-medium text-ink-secondary">Próximos 30 días</p>
        <div className="mt-1.5">
          {!hasPortfolio ? (
            <p className="font-mono tabular-nums text-xl sm:text-[22px] leading-tight font-semibold text-ink-dim">
              —
            </p>
          ) : (
            <CurrencyStack
              totals={summary.totalsNext30Days}
              emptyCurrency={normalizedEmptyCurrency}
              variableTypes={summary.variableTypesNext30Days}
              numberClassName={`font-mono tabular-nums text-xl sm:text-[22px] leading-tight font-semibold ${
                has30DayCash ? 'text-accent-text' : 'text-ink-secondary'
              }`}
            />
          )}
        </div>
        {hasPortfolio && (
          <SummaryNotes
            variableTypes={summary.variableTypesNext30Days}
            hasDollarLinked={summary.hasDollarLinkedNext30Days}
            hideVariableNote={!has30DayCurrencies}
          />
        )}
        <p className="mt-1.5 text-xs text-ink-muted">
          {!hasPortfolio
            ? 'Agregá activos para proyectar'
            : has30DayCash
              ? `${summary.countNext30Days} ${summary.countNext30Days === 1 ? 'cobro previsto' : 'cobros previstos'}`
              : 'Sin cobros en los próximos 30 días'}
        </p>
      </div>

      {/* 3. Total acumulado futuro */}
      <div className="px-4 sm:px-5 py-4 sm:py-5 flex flex-col justify-between">
        <p className="text-[13px] font-medium text-ink-secondary">Total acumulado futuro</p>
        <div className="mt-1.5">
          {!hasPortfolio ? (
            <p className="font-mono tabular-nums text-xl sm:text-[22px] leading-tight font-semibold text-ink-dim">
              —
            </p>
          ) : (
            <CurrencyStack
              totals={summary.totalsAllFuture}
              emptyCurrency={normalizedEmptyCurrency}
              variableTypes={summary.variableTypesAllFuture}
              numberClassName={`font-mono tabular-nums text-xl sm:text-[22px] leading-tight font-semibold ${
                hasFutureCash ? 'text-ink' : 'text-ink-secondary'
              }`}
            />
          )}
        </div>
        {hasPortfolio && (
          <SummaryNotes
            variableTypes={summary.variableTypesAllFuture}
            hasDollarLinked={summary.hasDollarLinkedAllFuture}
            hideVariableNote={!hasFutureCurrencies}
          />
        )}
        <p className="mt-1.5 text-xs text-ink-muted">
          {!hasPortfolio
            ? 'Renta y amortización pendiente'
            : hasFutureCash && summary.lastPaymentDate
              ? `${summary.countAllFuture} ${summary.countAllFuture === 1 ? 'cobro' : 'cobros'} · hasta ${formatMonthYearAR(summary.lastPaymentDate)}`
              : 'Sin pagos futuros registrados'}
        </p>
      </div>
    </section>
  );
}
