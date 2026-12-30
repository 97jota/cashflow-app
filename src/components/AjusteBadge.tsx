import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { BondAjuste } from '../types';
import { getAjusteBadgeLabel } from '../utils/cashflow';

const POPOVER_OPEN_EVENT = 'mff:ajuste-popover-open';
const VIEWPORT_MARGIN = 12;
const POPOVER_GAP = 8;
const POPOVER_MAX_WIDTH = 272;

export type AjusteBadgeCode = 'CER' | 'TAMAR' | 'BADLAR' | 'DUAL' | 'DL' | 'Variable';

export const AJUSTE_BADGE_DESCRIPTIONS: Record<AjusteBadgeCode, string> = {
  Variable:
    'Tasa variable: los cupones dependen de una tasa de referencia y su monto final es variable.',
  TAMAR:
    'Ajustado por TAMAR: los cupones se calculan según la evolución de la tasa mayorista de plazos fijos en pesos. El monto final es variable.',
  BADLAR:
    'Ajustado por BADLAR: los cupones se calculan según la tasa de interés de depósitos a plazo fijo en pesos. El monto final es variable.',
  DUAL: 'Bono Dual: ajusta según las condiciones duales (mayor rendimiento entre tasa y CER/inflación). El monto final es variable.',
  CER: 'Ajustado por CER: los cupones y/o amortizaciones se actualizan según la inflación oficial. El monto final es variable.',
  DL: 'Dollar Linked: el activo está atado al dólar oficial; los pagos se calculan en dólares y se cobran en pesos al TC mayorista de hoy.',
};

export function resolveAjusteBadgeCode(
  ajuste?: BondAjuste | string | null,
): AjusteBadgeCode | null {
  return getAjusteBadgeLabel(ajuste);
}

interface PopoverCoords {
  top: number;
  left: number;
  maxWidth: number;
}

interface AjusteBadgeProps {
  ajuste?: BondAjuste | string | null;
}

export function AjusteBadge({ ajuste }: AjusteBadgeProps) {
  const code = resolveAjusteBadgeCode(ajuste);
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const instanceId = useId();
  const popoverId = `${instanceId}-popover`;

  useLayoutEffect(() => {
    if (!isOpen || !buttonRef.current || !popoverRef.current) return;

    const triggerRect = buttonRef.current.getBoundingClientRect();
    const popoverEl = popoverRef.current;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const maxWidth = Math.min(POPOVER_MAX_WIDTH, viewportW - VIEWPORT_MARGIN * 2);

    const measuredW = Math.min(popoverEl.offsetWidth || maxWidth, maxWidth);
    const measuredH = popoverEl.offsetHeight || 96;

    let left = triggerRect.left;
    if (left + measuredW > viewportW - VIEWPORT_MARGIN) {
      left = viewportW - VIEWPORT_MARGIN - measuredW;
    }
    if (left < VIEWPORT_MARGIN) {
      left = VIEWPORT_MARGIN;
    }

    let top = triggerRect.bottom + POPOVER_GAP;
    const overflowsBottom = top + measuredH > viewportH - VIEWPORT_MARGIN;
    const topAbove = triggerRect.top - POPOVER_GAP - measuredH;
    if (overflowsBottom && topAbove >= VIEWPORT_MARGIN) {
      top = topAbove;
    } else if (overflowsBottom) {
      top = Math.max(VIEWPORT_MARGIN, viewportH - VIEWPORT_MARGIN - measuredH);
    }

    setCoords({ top, left, maxWidth });
  }, [isOpen, code]);

  useEffect(() => {
    if (!isOpen) return;

    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node | null;
      if (!target) return;
      if (buttonRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setIsOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
      buttonRef.current?.focus();
    }

    function handleOtherOpen(event: Event) {
      const customEvent = event as CustomEvent<string>;
      if (customEvent.detail !== instanceId) {
        setIsOpen(false);
      }
    }

    function handleViewportChange() {
      setIsOpen(false);
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener(POPOVER_OPEN_EVENT, handleOtherOpen);
    window.addEventListener('scroll', handleViewportChange, true);
    window.addEventListener('resize', handleViewportChange);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener(POPOVER_OPEN_EVENT, handleOtherOpen);
      window.removeEventListener('scroll', handleViewportChange, true);
      window.removeEventListener('resize', handleViewportChange);
    };
  }, [isOpen, instanceId]);

  if (!code) return null;

  const description = AJUSTE_BADGE_DESCRIPTIONS[code];

  function handleToggle(event: React.MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    event.preventDefault();

    if (isOpen) {
      setIsOpen(false);
      return;
    }

    setCoords(null);
    window.dispatchEvent(new CustomEvent<string>(POPOVER_OPEN_EVENT, { detail: instanceId }));
    setIsOpen(true);
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={handleToggle}
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.stopPropagation();
          }
        }}
        aria-label={`Ver qué significa ${code}`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen ? popoverId : undefined}
        className="inline-flex items-center rounded border border-warning-border bg-warning-bg px-1.5 py-[1px] font-mono text-[10px] font-semibold leading-tight tracking-wide text-warning-strong whitespace-nowrap shrink-0 align-middle cursor-pointer transition-all hover:brightness-110 active:scale-[0.97] focus:outline-none focus-visible:ring-1 focus-visible:ring-warning"
      >
        {code}
      </button>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            id={popoverId}
            role="dialog"
            data-ajuste-popover="true"
            aria-label={`Descripción de ${code}`}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            style={
              coords
                ? { top: coords.top, left: coords.left, maxWidth: coords.maxWidth }
                : { top: VIEWPORT_MARGIN, left: VIEWPORT_MARGIN, maxWidth: POPOVER_MAX_WIDTH, visibility: 'hidden' }
            }
            className="fixed z-[70] rounded-xl border border-line-strong bg-surface p-3 shadow-[var(--theme-shadow)]"
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="inline-flex items-center rounded border border-warning-border bg-warning-bg px-1.5 py-[1px] font-mono text-[10px] font-semibold leading-tight tracking-wide text-warning-strong">
                {code}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsOpen(false);
                }}
                aria-label="Cerrar descripción"
                className="inline-flex h-6 w-6 -my-1 -mr-1 items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-ink-secondary">{description}</p>
          </div>,
          document.body,
        )}
    </>
  );
}
