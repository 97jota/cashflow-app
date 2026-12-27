import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { formatMoney, formatSummaryAmount } from '../utils/cashflow';

const POPOVER_OPEN_EVENT = 'mff:compact-amount-popover-open';
const VIEWPORT_MARGIN = 12;
const POPOVER_GAP = 8;
const POPOVER_MAX_WIDTH = 264;

interface PopoverCoords {
  top: number;
  left: number;
  maxWidth: number;
}

export interface CompactAmountProps {
  value: number;
  currency: string;
  isEstimated?: boolean;
  align?: 'left' | 'right';
  numberClassName: string;
  currencyClassName: string;
}

export function CompactAmount({
  value,
  currency,
  isEstimated = false,
  align = 'left',
  numberClassName,
  currencyClassName,
}: CompactAmountProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const instanceId = useId();
  const popoverId = `${instanceId}-popover`;

  const { display, isCompact } = formatSummaryAmount(value);
  const displayWithPrefix = isEstimated ? `~ ${display}` : display;
  const exactMoney = formatMoney(value, currency);
  const exactText = isEstimated ? `~ ${exactMoney}` : exactMoney;
  const isInteractive = value !== 0;

  useLayoutEffect(() => {
    if (!isOpen || !buttonRef.current || !popoverRef.current) return;

    const triggerRect = buttonRef.current.getBoundingClientRect();
    const popoverEl = popoverRef.current;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const maxWidth = Math.min(POPOVER_MAX_WIDTH, viewportW - VIEWPORT_MARGIN * 2);

    const measuredW = Math.min(popoverEl.offsetWidth || maxWidth, maxWidth);
    const measuredH = popoverEl.offsetHeight || 72;

    let left = align === 'right' ? triggerRect.right - measuredW : triggerRect.left;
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
  }, [isOpen, align, exactText]);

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

  if (!isInteractive) {
    return (
      <span className="inline-flex items-baseline whitespace-nowrap">
        <span className={numberClassName}>{displayWithPrefix}</span>
        <span className={currencyClassName}>{currency}</span>
      </span>
    );
  }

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
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.stopPropagation();
          }
        }}
        aria-label={`Ver monto exacto: ${exactText}`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen ? popoverId : undefined}
        className={`inline-flex items-baseline whitespace-nowrap cursor-pointer border-b border-dotted transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-accent/60 rounded-[2px] ${
          align === 'right' ? 'text-right' : 'text-left'
        } ${
          isCompact
            ? 'border-ink-muted/70 hover:border-ink-secondary'
            : 'border-ink-dim/45 hover:border-ink-muted'
        }`}
      >
        <span className={numberClassName}>{displayWithPrefix}</span>
        <span className={currencyClassName}>{currency}</span>
      </button>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            id={popoverId}
            role="dialog"
            data-compact-amount-popover="true"
            aria-label={isEstimated ? 'Monto estimado exacto' : 'Monto exacto'}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            style={
              coords
                ? { top: coords.top, left: coords.left, maxWidth: coords.maxWidth }
                : {
                    top: VIEWPORT_MARGIN,
                    left: VIEWPORT_MARGIN,
                    maxWidth: POPOVER_MAX_WIDTH,
                    visibility: 'hidden',
                  }
            }
            className="fixed z-[70] rounded-xl border border-line-strong bg-surface p-3 shadow-[var(--theme-shadow)]"
          >
            <div className="flex items-center justify-between gap-3 mb-1">
              <span className="text-[11px] font-medium text-ink-muted">
                {isEstimated ? 'Monto estimado exacto' : 'Monto exacto'}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsOpen(false);
                }}
                aria-label="Cerrar monto exacto"
                className="inline-flex h-6 w-6 -my-1 -mr-1 items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="font-mono tabular-nums text-sm font-semibold text-ink whitespace-nowrap">
              {exactText}
            </p>
          </div>,
          document.body,
        )}
    </>
  );
}
