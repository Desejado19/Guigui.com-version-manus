import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'motion/react';
import { Toast, ToastData, ToastType } from './Toast';

export type { ToastType };

export interface ToastOptions {
  id?: string;
  description?: string;
  duration?: number;
  dedupeKey?: string;
}

interface ToastItem extends ToastData {}

const DEFAULT_DURATION: Record<ToastType, number> = {
  success: 4000,
  info: 4000,
  warning: 5000,
  error: 6000,
};

const MAX_TOASTS = 5;

interface ToastContextValue {
  toasts: ToastItem[];
  show: (type: ToastType, title: string, description?: string, options?: ToastOptions) => string;
  success: (title: string, description?: string, options?: ToastOptions) => string;
  error: (title: string, description?: string, options?: ToastOptions) => string;
  warning: (title: string, description?: string, options?: ToastOptions) => string;
  info: (title: string, description?: string, options?: ToastOptions) => string;
  dismiss: (id: string) => void;
  dismissAll: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export const useToast = (): ToastContextValue => {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within <ToastProvider>.');
  return ctx;
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counterRef = useRef(0);
  const dedupeMapRef = useRef<Map<string, string>>(new Map());
  const keysRef = useRef<Set<string>>(new Set());

  const dismiss = useCallback((id: string) => {
    for (const [k, v] of dedupeMapRef.current) {
      if (v === id) { dedupeMapRef.current.delete(k); break; }
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const dismissAll = useCallback(() => setToasts([]), []);

  const show = useCallback((type: ToastType, title: string, description?: string, options?: ToastOptions) => {
    const dedupeKey = options?.dedupeKey || `${type}|${title}|${description || ''}`;
    const existingId = dedupeMapRef.current.get(dedupeKey);
    if (existingId) return existingId;

    const id = options?.id || `toast-${Date.now()}-${++counterRef.current}`;
    const duration = options?.duration !== undefined ? options.duration : DEFAULT_DURATION[type];
    const item: ToastItem = {
      id,
      type,
      title,
      description,
      duration,
    };
    dedupeMapRef.current.set(dedupeKey, id);

    setToasts((prev) => {
      const next = [...prev, item as ToastItem];
      // limit
      if (next.length > MAX_TOASTS) {
        const overflow = next.length - MAX_TOASTS;
        return next.slice(overflow);
      }
      return next;
    });

    return id;
  }, []);

  const success = useCallback((title: string, description?: string, options?: ToastOptions) => show('success', title, description, options), [show]);
  const error = useCallback((title: string, description?: string, options?: ToastOptions) => show('error', title, description, options), [show]);
  const warning = useCallback((title: string, description?: string, options?: ToastOptions) => show('warning', title, description, options), [show]);
  const info = useCallback((title: string, description?: string, options?: ToastOptions) => show('info', title, description, options), [show]);

  const value = useMemo<ToastContextValue>(() => ({
    toasts,
    show,
    success,
    error,
    warning,
    info,
    dismiss,
    dismissAll,
  }), [toasts, show, success, error, warning, info, dismiss, dismissAll]);

  const container = (
    <div
      className="fixed z-[1100] flex flex-col gap-2 pointer-events-none top-4 right-4 left-4 sm:left-auto sm:right-6 sm:top-6 sm:w-full sm:max-w-sm"
      aria-label="Notificações"
      role="region"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto">
            <Toast toast={t as ToastData} onClose={dismiss} />
          </div>
        ))}
      </AnimatePresence>
    </div>
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {typeof document !== 'undefined' && createPortal(container, document.body)}
    </ToastContext.Provider>
  );
};

export default ToastProvider;