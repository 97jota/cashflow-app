import type { BondAjuste } from '../types';
import { getAjusteBadgeLabel, getAjusteTooltip } from '../utils/cashflow';

interface AjusteBadgeProps {
  ajuste?: BondAjuste | string | null;
}

export function AjusteBadge({ ajuste }: AjusteBadgeProps) {
  const label = getAjusteBadgeLabel(ajuste);
  if (!label) return null;

  const tooltip = getAjusteTooltip(ajuste);

  return (
    <span
      title={tooltip}
      aria-label={tooltip ?? label}
      className="inline-flex items-center rounded border border-warning-border bg-warning-bg px-1.5 py-[1px] font-mono text-[10px] font-semibold leading-tight tracking-wide text-warning-strong whitespace-nowrap shrink-0 align-middle"
    >
      {label}
    </span>
  );
}
