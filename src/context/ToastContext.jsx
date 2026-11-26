import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback((message, type = 'info', duration = 3500) => {
    const id = Date.now() + Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, message, type }]);

    if (duration > 0) {
      setTimeout(() => {
        removeToast(id);
      }, duration);
    }
  }, [removeToast]);

  const success = useCallback((msg, duration) => addToast(msg, 'success', duration), [addToast]);
  const error = useCallback((msg, duration) => addToast(msg, 'error', duration || 4500), [addToast]);
  const warning = useCallback((msg, duration) => addToast(msg, 'warning', duration), [addToast]);
  const info = useCallback((msg, duration) => addToast(msg, 'info', duration), [addToast]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.__toast = { success, error, warning, info, addToast };
    }
    return () => {
      if (typeof window !== 'undefined' && window.__toast) {
        delete window.__toast;
      }
    };
  }, [success, error, warning, info, addToast]);

  return (
    <ToastContext.Provider value={{ addToast, success, error, warning, info, removeToast }}>
      {children}
      {/* Floating Toasts Viewport */}
      <div className="fixed bottom-5 right-5 z-[70] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-3 sm:px-0">
        {toasts.map((t) => {
          const styleMap = {
            success: {
              bg: 'var(--bg-modal)',
              borderColor: 'var(--success-border)',
              color: 'var(--text-primary)',
            },
            error: {
              bg: 'var(--bg-modal)',
              borderColor: 'var(--danger-border)',
              color: 'var(--text-primary)',
            },
            warning: {
              bg: 'var(--bg-modal)',
              borderColor: 'var(--warning-border)',
              color: 'var(--text-primary)',
            },
            info: {
              bg: 'var(--bg-modal)',
              borderColor: 'var(--info-border)',
              color: 'var(--text-primary)',
            },
          };
          const s = styleMap[t.type] || styleMap.info;
          return (
            <div
              key={t.id}
              style={{ backgroundColor: s.bg, borderColor: s.borderColor, color: s.color }}
              className="pointer-events-auto flex items-start gap-3 p-3.5 rounded-xl border shadow-2xl backdrop-blur-md text-xs font-medium animate-toast-in transition-all"
            >
              <div className="shrink-0 mt-0.5">
                {t.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />}
                {t.type === 'error' && <XCircle className="w-4 h-4 text-rose-500 dark:text-rose-400" />}
                {t.type === 'warning' && <AlertTriangle className="w-4 h-4 text-amber-500 dark:text-amber-400" />}
                {t.type === 'info' && <Info className="w-4 h-4 text-blue-500 dark:text-blue-400" />}
              </div>
              <div className="flex-1 leading-snug break-words">
                {t.message}
              </div>
              <button
                onClick={() => removeToast(t.id)}
                className="text-ink-muted hover:text-ink shrink-0 cursor-pointer p-0.5 rounded-md transition-colors"
                title="Закрыть"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    // Graceful fallback if invoked outside provider
    return {
      success: (msg) => console.log('[Toast Success]', msg),
      error: (msg) => console.error('[Toast Error]', msg),
      warning: (msg) => console.warn('[Toast Warning]', msg),
      info: (msg) => console.info('[Toast Info]', msg)
    };
  }
  return ctx;
}
