import type {
  BondAjuste,
  BondData,
  BondsCatalog,
  CashFlowRow,
  CurrencyTotals,
  PortfolioPosition,
  PortfolioSummary,
  VariableNoAmountAjuste,
  WholesaleFxRate,
} from '../types';

const MS_PER_DAY = 86_400_000;

export const VARIABLE_INDEX_ORDER: VariableNoAmountAjuste[] = [
  'CER',
  'TAMAR',
  'BADLAR',
  'DUAL',
  'TASA_VARIABLE',
];

export const ESTIMATED_PAYMENTS_NOTE =
  '~ incluye pagos variables/indexados estimados a valores actuales';

export const DOLLAR_LINKED_INLINE_NOTE = 'al TC mayorista de hoy';
export const DOLLAR_LINKED_TOTAL_NOTE = 'incluye Dollar Linked al TC mayorista de hoy';

export function normalizeBondAjuste(ajuste?: string | null): BondAjuste {
  const normalized =
    typeof ajuste === 'string' ? ajuste.trim().toUpperCase().replace(/\s+/g, ' ') : '';
  if (normalized === 'CER') return 'CER';
  if (normalized === 'TAMAR') return 'TAMAR';
  if (normalized === 'BADLAR') return 'BADLAR';
  if (normalized === 'DUAL' || normalized === 'DUALES') return 'DUAL';
  if (
    normalized === 'DOLLAR_LINKED' ||
    normalized === 'DOLLAR LINKED' ||
    normalized === 'DL'
  ) {
    return 'DOLLAR_LINKED';
  }
  if (normalized === 'TASA_VARIABLE' || normalized === 'TASA VARIABLE') {
    return 'TASA_VARIABLE';
  }
  return 'FIJO';
}

export function getVariableNoAmountType(
  ajuste?: string | null,
): VariableNoAmountAjuste | null {
  const normalized = normalizeBondAjuste(ajuste);
  if (
    normalized === 'CER' ||
    normalized === 'TAMAR' ||
    normalized === 'BADLAR' ||
    normalized === 'DUAL' ||
    normalized === 'TASA_VARIABLE'
  ) {
    return normalized;
  }
  return null;
}

export function isVariableNoAmountAjuste(ajuste?: string | null): boolean {
  return getVariableNoAmountType(ajuste) !== null;
}

export function isDollarLinkedAjuste(ajuste?: string | null): boolean {
  return normalizeBondAjuste(ajuste) === 'DOLLAR_LINKED';
}

export function isVariableAjuste(ajuste?: string | null): boolean {
  return normalizeBondAjuste(ajuste) !== 'FIJO';
}

export function getVariablePaymentLabel(ajuste?: string | null): string | null {
  switch (getVariableNoAmountType(ajuste)) {
    case 'CER':
      return 'Pago variable (ajusta por CER)';
    case 'TAMAR':
      return 'Pago variable (ajusta por TAMAR)';
    case 'BADLAR':
      return 'Pago variable (ajusta por BADLAR)';
    case 'DUAL':
      return 'Pago variable (bono Dual)';
    case 'TASA_VARIABLE':
      return 'Pago variable (tasa variable)';
    default:
      return null;
  }
}

export function sortVariableTypes(
  types: Iterable<VariableNoAmountAjuste>,
): VariableNoAmountAjuste[] {
  const set = new Set(types);
  return VARIABLE_INDEX_ORDER.filter((code) => set.has(code));
}

export function formatVariableTypeLabel(type: VariableNoAmountAjuste): string {
  return type === 'TASA_VARIABLE' ? 'tasa variable' : type;
}

export function formatVariableTypesList(types: Iterable<VariableNoAmountAjuste>): string {
  return sortVariableTypes(types).map(formatVariableTypeLabel).join('/');
}

export function formatVariablePaymentsNote(
  types: Iterable<VariableNoAmountAjuste>,
): string | null {
  const formatted = formatVariableTypesList(types);
  if (!formatted) return null;
  return `+ pagos variables (${formatted})`;
}

export function getAjusteBadgeLabel(
  ajuste?: string | null,
): 'CER' | 'TAMAR' | 'BADLAR' | 'DUAL' | 'DL' | 'Variable' | null {
  switch (normalizeBondAjuste(ajuste)) {
    case 'CER':
      return 'CER';
    case 'TAMAR':
      return 'TAMAR';
    case 'BADLAR':
      return 'BADLAR';
    case 'DUAL':
      return 'DUAL';
    case 'DOLLAR_LINKED':
      return 'DL';
    case 'TASA_VARIABLE':
      return 'Variable';
    default:
      return null;
  }
}

export function getAjusteTooltip(ajuste?: string | null): string | undefined {
  switch (normalizeBondAjuste(ajuste)) {
    case 'CER':
      return 'Pago variable (ajusta por CER)';
    case 'TAMAR':
      return 'Pago variable (ajusta por TAMAR)';
    case 'BADLAR':
      return 'Pago variable (ajusta por BADLAR)';
    case 'DUAL':
      return 'Pago variable (bono Dual)';
    case 'DOLLAR_LINKED':
      return 'Dollar Linked (al TC mayorista de hoy)';
    case 'TASA_VARIABLE':
      return 'Pago variable (tasa variable)';
    default:
      return undefined;
  }
}

export function getTodayLocal(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function parseIsoDateLocal(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function diffInDays(from: Date, to: Date): number {
  const utcFrom = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const utcTo = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((utcTo - utcFrom) / MS_PER_DAY);
}

export function formatDateAR(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return iso;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatMonthYearAR(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return iso;
  return `${match[2]}/${match[1]}`;
}

export function formatRelativeDays(days: number): string {
  if (days <= 0) return 'Hoy';
  if (days === 1) return 'Mañana';
  if (days <= 45) return `En ${days} días`;
  const months = Math.round(days / 30);
  if (months < 12) return `En ${months} meses`;
  const years = Math.floor(months / 12);
  const remMonths = months % 12;
  if (remMonths === 0) return years === 1 ? 'En 1 año' : `En ${years} años`;
  return `En ${years}a ${remMonths}m`;
}

export function formatAmount(value: number): string {
  const abs = Math.abs(value);
  const maxDecimals = abs > 0 && abs < 0.01 ? 4 : 2;
  return new Intl.NumberFormat('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: maxDecimals,
  }).format(value);
}

export function formatMoney(value: number, moneda: string): string {
  return `${formatAmount(value)} ${moneda}`;
}

export function formatSummaryAmount(value: number): { display: string; isCompact: boolean } {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';

  if (abs >= 1_000_000_000) {
    const formatted = new Intl.NumberFormat('es-AR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(abs / 1_000_000_000);
    return { display: `${sign}${formatted} B`, isCompact: true };
  }

  if (abs >= 1_000_000) {
    const formatted = new Intl.NumberFormat('es-AR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(abs / 1_000_000);
    return { display: `${sign}${formatted} M`, isCompact: true };
  }

  if (abs > 100_000) {
    const inThousands = abs / 1_000;
    if (Math.round(inThousands * 10) / 10 >= 1_000) {
      const formatted = new Intl.NumberFormat('es-AR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(abs / 1_000_000);
      return { display: `${sign}${formatted} M`, isCompact: true };
    }
    const formatted = new Intl.NumberFormat('es-AR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(inThousands);
    return { display: `${sign}${formatted} K`, isCompact: true };
  }

  if (abs >= 1_000) {
    const formatted = new Intl.NumberFormat('es-AR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(value);
    return { display: formatted, isCompact: false };
  }

  return { display: formatAmount(value), isCompact: false };
}

export function formatAmountMaybeEstimated(value: number, isEstimated: boolean): string {
  const formatted = formatAmount(value);
  return isEstimated ? `~ ${formatted}` : formatted;
}

export function formatMoneyMaybeEstimated(
  value: number,
  moneda: string,
  isEstimated: boolean,
): string {
  const formatted = formatMoney(value, moneda);
  return isEstimated ? `~ ${formatted}` : formatted;
}

export function formatNominales(value: number): string {
  return new Intl.NumberFormat('es-AR', {
    maximumFractionDigits: 4,
  }).format(value);
}

export function getSortedCurrencies(totals: CurrencyTotals): string[] {
  return Object.keys(totals).sort((a, b) => {
    if (a === 'USD' && b !== 'USD') return -1;
    if (b === 'USD' && a !== 'USD') return 1;
    if (a === 'ARS' && b !== 'ARS') return -1;
    if (b === 'ARS' && a !== 'ARS') return 1;
    return a.localeCompare(b);
  });
}

export function computeCashFlows(
  portfolio: PortfolioPosition[],
  catalog: BondsCatalog | null,
  today: Date = getTodayLocal(),
  tcActual: number | null = null,
): CashFlowRow[] {
  if (!catalog || portfolio.length === 0) return [];

  const hasValidTcActual =
    typeof tcActual === 'number' && Number.isFinite(tcActual) && tcActual > 0;

  const rows: CashFlowRow[] = [];

  for (const position of portfolio) {
    if (!Number.isFinite(position.nominales) || position.nominales <= 0) continue;
    const bond: BondData | undefined = catalog.bonos[position.ticker];
    if (!bond) continue;

    const base =
      Number.isFinite(bond.base_nominales) && bond.base_nominales > 0
        ? bond.base_nominales
        : 100;
    const factor = position.nominales / base;
    const ajuste = normalizeBondAjuste(bond.ajuste);
    const isVarNoAmount = isVariableNoAmountAjuste(ajuste);
    const hasValidTcBase =
      typeof bond.tc_base === 'number' &&
      Number.isFinite(bond.tc_base) &&
      bond.tc_base > 0;
    const tcApplied = ajuste === 'DOLLAR_LINKED' && hasValidTcBase && hasValidTcActual;
    const tcFactor = tcApplied ? tcActual / (bond.tc_base as number) : 1;
    const totalFactor = factor * tcFactor;

    bond.pagos.forEach((pago, index) => {
      const dateObj = parseIsoDateLocal(pago.fecha);
      if (!dateObj) return;
      const daysUntil = diffInDays(today, dateObj);
      if (daysUntil < 0) return;

      if (isVarNoAmount) {
        rows.push({
          id: `${bond.ticker}-${pago.fecha}-${index}`,
          fecha: pago.fecha,
          year: dateObj.getFullYear(),
          daysUntil,
          ticker: bond.ticker,
          nombre: bond.nombre,
          tipo: bond.tipo,
          moneda: bond.moneda || 'ARS',
          ajuste,
          isVariableNoAmount: true,
          tcApplied: false,
          nominales: position.nominales,
          renta: 0,
          amortizacion: 0,
          total: 0,
        });
        return;
      }

      const renta = totalFactor * (Number.isFinite(pago.renta) ? pago.renta : 0);
      const amortizacion =
        totalFactor * (Number.isFinite(pago.amortizacion) ? pago.amortizacion : 0);
      const total = renta + amortizacion;

      if (!Number.isFinite(total) || total <= 0) return;

      rows.push({
        id: `${bond.ticker}-${pago.fecha}-${index}`,
        fecha: pago.fecha,
        year: dateObj.getFullYear(),
        daysUntil,
        ticker: bond.ticker,
        nombre: bond.nombre,
        tipo: bond.tipo,
        moneda: bond.moneda || 'USD',
        ajuste,
        isVariableNoAmount: false,
        tcApplied,
        nominales: position.nominales,
        renta,
        amortizacion,
        total,
      });
    });
  }

  rows.sort((a, b) => {
    if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
    return a.ticker.localeCompare(b.ticker);
  });

  return rows;
}

export function normalizeSummaryCurrency(moneda: string): string {
  const normalized = moneda.trim().toUpperCase();
  return normalized === 'CCL' ? 'USD' : normalized || 'USD';
}

export function computeSummary(rows: CashFlowRow[]): PortfolioSummary {
  const totalsNext30Days: CurrencyTotals = {};
  const totalsAllFuture: CurrencyTotals = {};
  const variableTypesNext30Set = new Set<VariableNoAmountAjuste>();
  const variableTypesAllSet = new Set<VariableNoAmountAjuste>();
  let countNext30Days = 0;
  let hasDollarLinkedNext30Days = false;
  let hasDollarLinkedAllFuture = false;

  for (const row of rows) {
    const varType = getVariableNoAmountType(row.ajuste);
    const isDL = isDollarLinkedAjuste(row.ajuste);

    if (varType) {
      variableTypesAllSet.add(varType);
      if (row.daysUntil <= 30) {
        variableTypesNext30Set.add(varType);
        countNext30Days += 1;
      }
      continue;
    }

    const currency = normalizeSummaryCurrency(row.moneda);
    totalsAllFuture[currency] = (totalsAllFuture[currency] ?? 0) + row.total;
    if (isDL) hasDollarLinkedAllFuture = true;

    if (row.daysUntil <= 30) {
      totalsNext30Days[currency] = (totalsNext30Days[currency] ?? 0) + row.total;
      if (isDL) hasDollarLinkedNext30Days = true;
      countNext30Days += 1;
    }
  }

  if (rows.length === 0) {
    return {
      totalsNext30Days,
      countNext30Days: 0,
      hasDollarLinkedNext30Days: false,
      variableTypesNext30Days: [],
      totalsAllFuture,
      countAllFuture: 0,
      hasDollarLinkedAllFuture: false,
      variableTypesAllFuture: [],
      lastPaymentDate: null,
      nextPaymentDate: null,
      nextPaymentDays: null,
      nextPaymentTickers: [],
      nextPaymentTotals: {},
      nextPaymentHasDollarLinked: false,
      nextPaymentVariableTypes: [],
    };
  }

  const first = rows[0];
  const last = rows[rows.length - 1];
  const nextTickersSet = new Set<string>();
  const nextPaymentTotals: CurrencyTotals = {};
  const nextVariableTypesSet = new Set<VariableNoAmountAjuste>();
  let nextPaymentHasDollarLinked = false;

  for (const row of rows) {
    if (row.fecha !== first.fecha) break;
    nextTickersSet.add(row.ticker);
    const varType = getVariableNoAmountType(row.ajuste);
    if (varType) {
      nextVariableTypesSet.add(varType);
      continue;
    }
    const currency = normalizeSummaryCurrency(row.moneda);
    nextPaymentTotals[currency] = (nextPaymentTotals[currency] ?? 0) + row.total;
    if (isDollarLinkedAjuste(row.ajuste)) {
      nextPaymentHasDollarLinked = true;
    }
  }

  return {
    totalsNext30Days,
    countNext30Days,
    hasDollarLinkedNext30Days,
    variableTypesNext30Days: sortVariableTypes(variableTypesNext30Set),
    totalsAllFuture,
    countAllFuture: rows.length,
    hasDollarLinkedAllFuture,
    variableTypesAllFuture: sortVariableTypes(variableTypesAllSet),
    lastPaymentDate: last.fecha,
    nextPaymentDate: first.fecha,
    nextPaymentDays: first.daysUntil,
    nextPaymentTickers: Array.from(nextTickersSet),
    nextPaymentTotals,
    nextPaymentHasDollarLinked,
    nextPaymentVariableTypes: sortVariableTypes(nextVariableTypesSet),
  };
}

export function parseNumericInput(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return Number.NaN;
  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');
  let normalized = cleaned;

  if (hasComma && hasDot) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    if (/^[1-9]\d{0,2}(,\d{3})+$/.test(cleaned)) {
      normalized = cleaned.replace(/,/g, '');
    } else {
      normalized = cleaned.replace(',', '.');
    }
  } else if (hasDot) {
    if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(cleaned)) {
      normalized = cleaned.replace(/\./g, '');
    }
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

export function formatSyncTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatWholesaleFxRef(fx: WholesaleFxRate | null | undefined): string | null {
  if (!fx || !Number.isFinite(fx.venta) || fx.venta <= 0) return null;
  const formattedRate = new Intl.NumberFormat('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(fx.venta);

  let dateSuffix = '';
  if (fx.fechaActualizacion) {
    const parsedDate = new Date(fx.fechaActualizacion);
    if (!Number.isNaN(parsedDate.getTime())) {
      const formattedDate = new Intl.DateTimeFormat('es-AR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: 'America/Argentina/Buenos_Aires',
      }).format(parsedDate);
      dateSuffix = ` (${formattedDate})`;
    }
  }

  return `TC mayorista ref.: $${formattedRate}${dateSuffix}`;
}
