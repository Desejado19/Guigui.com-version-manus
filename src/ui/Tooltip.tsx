import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';

export type TooltipPosition = 'top' | 'bottom' | 'left' | 'right' | 'auto';

export interface TooltipProps {
  content?: React.ReactNode;
  title?: React.ReactNode;
  description?: React.ReactNode;
  position?: TooltipPosition;
  delay?: number;
  maxWidth?: number;
  disabled?: boolean;
  children: React.ReactElement;
  className?: string;
}

const GAP = 8;
const VIEWPORT_PADDING = 8;

const reducedMotion =
  typeof window !== 'undefined' &&
  !!window.matchMedia &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const Tooltip: React.FC<TooltipProps> = ({
  content,
  title,
  description,
  position = 'auto',
  delay = 300,
  maxWidth = 240,
  disabled = false,
  children,
  className = '',
}) => {
  const tooltipId = useId();
  const triggerRef = useRef<HTMLElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const showTimer = useRef<number | null>(null);
  const hideTimer = useRef<number | null>(null);
  const touchTimer = useRef<number | null>(null);

  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0, placement: 'top' as Exclude<TooltipPosition, 'auto'> });

  const clearTimers = useCallback(() => {
    if (showTimer.current) window.clearTimeout(showTimer.current);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    if (touchTimer.current) window.clearTimeout(touchTimer.current);
    showTimer.current = null;
    hideTimer.current = null;
    touchTimer.current = null;
  }, []);

  const compute = useCallback(() => {
    const trigger = triggerRef.current;
    const tip = tooltipRef.current;
    if (!trigger) return;
    const t = trigger.getBoundingClientRect();
    const tipW = tip?.offsetWidth || maxWidth;
    const tipH = tip?.offsetHeight || 32;

    // Resolve 'auto' to top/bottom based on available space.
    let placement: Exclude<TooltipPosition, 'auto'> = position === 'auto' ? 'top' : (position as Exclude<TooltipPosition, 'auto'>);
    if (position === 'auto') {
      const spaceTop = t.top;
      const spaceBottom = window.innerHeight - t.bottom;
      if (spaceTop < tipH + GAP && spaceBottom >= spaceTop) placement = 'bottom';
      else if (spaceTop >= tipH + GAP) placement = 'top';
      else placement = spaceBottom >= spaceTop ? 'bottom' : 'top';
    }

    let top = 0;
    let left = 0;
    switch (placement) {
      case 'top':
        top = t.top + window.scrollY - tipH - GAP;
        left = t.left + window.scrollX + t.width / 2 - tipW / 2;
        break;
      case 'bottom':
        top = t.bottom + window.scrollY + GAP;
        left = t.left + window.scrollX + t.width / 2 - tipW / 2;
        break;
      case 'left':
        top = t.top + window.scrollY + t.height / 2 - tipH / 2;
        left = t.left + window.scrollX - tipW - GAP;
        break;
      case 'right':
        top = t.top + window.scrollY + t.height / 2 - tipH / 2;
        left = t.right + window.scrollX + GAP;
        break;
    }

    // Clamp to viewport.
    const minLeft = VIEWPORT_PADDING + window.scrollX;
    const maxLeft = window.innerWidth - tipW - VIEWPORT_PADDING + window.scrollX;
    const minTop = VIEWPORT_PADDING + window.scrollY;
    const maxTop = window.innerHeight - tipH - VIEWPORT_PADDING + window.scrollY;
    setCoords({
      top: Math.max(minTop, Math.min(top, maxTop)),
      left: Math.max(minLeft, Math.min(left, maxLeft)),
      placement,
    });
  }, [position, maxWidth]);

  const show = useCallback(() => {
    if (disabled) return;
    clearTimers();
    showTimer.current = window.setTimeout(() => setOpen(true), delay);
  }, [delay, disabled, clearTimers]);

  const showNow = useCallback(() => {
    if (disabled) return;
    clearTimers();
    setOpen(true);
  }, [disabled, clearTimers]);

  const hide = useCallback(() => {
    clearTimers();
    hideTimer.current = window.setTimeout(() => setOpen(false), 50);
  }, [clearTimers]);

  const handleTouch = useCallback(() => {
    if (disabled) return;
    clearTimers();
    setOpen(true);
    touchTimer.current = window.setTimeout(() => setOpen(false), 2000);
  }, [disabled, clearTimers]);

  // Position after open (and on scroll/resize). Re-measure on the next frame
  // so the tooltip element has been measured.
  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(compute);
    const raf2 = requestAnimationFrame(compute);
    const onScrollResize = () => compute();
    window.addEventListener('scroll', onScrollResize, true);
    window.addEventListener('resize', onScrollResize);
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(raf2);
      window.removeEventListener('scroll', onScrollResize, true);
      window.removeEventListener('resize', onScrollResize);
    };
  }, [open, compute]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const childProps = (children.props || {}) as Record<string, any>;
  const child = React.cloneElement(children as React.ReactElement<any>, {
    ref: (node: HTMLElement | null) => {
      triggerRef.current = node;
      const { ref } = children as { ref?: React.Ref<HTMLElement> };
      if (typeof ref === 'function') ref(node);
      else if (ref && typeof ref === 'object') (ref as React.MutableRefObject<HTMLElement | null>).current = node;
    },
    onMouseEnter: (e: React.MouseEvent) => {
      childProps.onMouseEnter?.(e);
      show();
    },
    onMouseLeave: (e: React.MouseEvent) => {
      childProps.onMouseLeave?.(e);
      hide();
    },
    onFocus: (e: React.FocusEvent) => {
      childProps.onFocus?.(e);
      showNow();
    },
    onBlur: (e: React.FocusEvent) => {
      childProps.onBlur?.(e);
      hide();
    },
    onTouchStart: (e: React.TouchEvent) => {
      childProps.onTouchStart?.(e);
      handleTouch();
    },
    'aria-describedby': open ? tooltipId : childProps['aria-describedby'],
  });

  const hasContent = !!(title || description || content);

  return (
    <>
      {child}
      {createPortal(
        <AnimatePresence>
          {open && hasContent && (
            <motion.div
              ref={tooltipRef}
              id={tooltipId}
              role="tooltip"
              initial={reducedMotion ? false : { opacity: 0, scale: 0.96 }}
              animate={reducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
              transition={{ duration: reducedMotion ? 0 : 0.12, ease: 'easeOut' }}
              className={`pointer-events-none fixed z-[1100] rounded-lg bg-slate-900 text-white shadow-lg ${className}`}
              style={{ top: coords.top, left: coords.left, maxWidth, fontSize: '0.75rem', lineHeight: 1.4, padding: '6px 10px' }}
            >
              {title && <div className="font-bold text-white">{title}</div>}
              {description && <div className={`text-slate-200 ${title ? 'mt-0.5' : ''}`}>{description}</div>}
              {!title && !description && content}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
};

export default Tooltip;
