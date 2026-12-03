import React, { useEffect, useState } from 'react';
import { CheckCircle2, XCircle, AlertTriangle, Info, X } from 'lucide-react';
import { motion } from 'motion/react';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastData {
  id: string;
  type: ToastType;
  title: string;
  description?: string;
  duration: number;
}

const ICONS: Record<ToastType, React.ReactNode> = {
  success: <CheckCircle2 className="w-5 h-5" />,
  error: <XCircle className="w-5 h-5" />,
  warning: <AlertTriangle className="w-5 h-5" />,
  info: <Info className="w-5 h-5" />,
};

const ACCENT: Record<ToastType, string> = {
  success: 'text-emerald-600',
  error: 'text-red-600',
  warning: 'text-amber-600',
  info: 'text-sky-600',
};

const ROLE: Record<ToastType, string> = {
  success: 'status',
  info: 'status',
  warning: 'alert',
  error: 'alert',
};

const LIVE: Record<ToastType, 'polite' | 'assertive'> = {
  success: 'polite',
  info: 'polite',
  warning: 'assertive',
  error: 'assertive',
};

export const Toast: React.FC<{ toast: ToastData; onClose: (id: string) => void }> = ({ toast, onClose }) => {
  const [progress, setProgress] = useState(100);
  const sticky = toast.duration <= 0;

  useEffect(() => {
    if (sticky) return;
    const start = Date.now();
    const duration = toast.duration;
    let raf = 0;
    const tick = () => {
      const elapsed = Date.now() - start;
      const remaining = Math.max(0, 100 - (elapsed / duration) * 100);
      setProgress(remaining);
      if (remaining > 0) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [toast.duration, sticky]);

  useEffect(() => {
    if (sticky) return;
    const t = window.setTimeout(() => onClose(toast.id), toast.duration);
    return () => window.clearTimeout(t);
  }, [toast.id, toast.duration, sticky, onClose]);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 40, scale: 0.96 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 40, scale: 0.96 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      role={ROLE[toast.type]}
      aria-live={LIVE[toast.type]}
      aria-atomic="true"
      className="relative w-full max-w-sm overflow-hidden rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] shadow-lg"
    >
      <div className="flex items-start gap-3 px-4 py-3">
        <span className={`shrink-0 mt-0.5 ${ACCENT[toast.type]}`}>{ICONS[toast.type]}</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">{toast.title}</p>
          {toast.description && (
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{toast.description}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => onClose(toast.id)}
          aria-label="Fechar notificação"
          className="shrink-0 -mr-1 -mt-1 h-7 w-7 inline-flex items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      {!sticky && (
        <div className="h-0.5 w-full bg-slate-100 dark:bg-slate-800">
          <div
            className={`h-full ${toast.type === 'success' ? 'bg-emerald-500' : toast.type === 'error' ? 'bg-red-500' : toast.type === 'warning' ? 'bg-amber-500' : 'bg-sky-500'}`}
            style={{ width: `${progress}%`, transition: 'width 100ms linear' }}
          />
        </div>
      )}
    </motion.div>
  );
};

export default Toast;