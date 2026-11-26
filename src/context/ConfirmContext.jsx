import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { AlertTriangle, Trash2, Info, X } from 'lucide-react';

const ConfirmContext = createContext(null);

/**
 * Глобальный провайдер кастомного ConfirmDialog вместо нативного window.confirm().
 * API: const ok = await confirm({ title, message, confirmText, cancelText, variant })
 */
export function ConfirmProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const resolverRef = useRef(null);

  const closeWith = useCallback((result) => {
    if (resolverRef.current) {
      resolverRef.current(result);
      resolverRef.current = null;
    }
    setDialog(null);
  }, []);

  const confirm = useCallback((options) => {
    // Поддержка вызова confirm('Текст?') и confirm({ title, message, ... })
    const opts =
      typeof options === 'string'
        ? { message: options }
        : (options || {});

    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setDialog({
        title: opts.title || 'Подтвердите действие',
        message: opts.message || 'Вы уверены, что хотите продолжить?',
        confirmText: opts.confirmText || 'Подтвердить',
        cancelText: opts.cancelText || 'Отмена',
        variant: opts.variant || 'danger', // 'danger' | 'warning' | 'info'
      });
    });
  }, []);

  useEffect(() => {
    if (!dialog) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeWith(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dialog, closeWith]);

  const variantMeta = {
    danger: {
      icon: Trash2,
      iconBox: 'bg-rose-500/15 text-rose-500 dark:text-rose-400 border border-rose-500/30',
      confirmBtn: 'btn-danger',
    },
    warning: {
      icon: AlertTriangle,
      iconBox: 'bg-amber-500/15 text-amber-500 dark:text-amber-400 border border-amber-500/30',
      confirmBtn: 'bg-amber-600 hover:bg-amber-500 text-white border border-transparent font-semibold',
    },
    info: {
      icon: Info,
      iconBox: 'bg-blue-500/15 text-blue-500 dark:text-blue-400 border border-blue-500/30',
      confirmBtn: 'btn-primary',
    },
  };

  const meta = dialog ? (variantMeta[dialog.variant] || variantMeta.danger) : null;
  const Icon = meta?.icon || AlertTriangle;

  return (
    <ConfirmContext.Provider value={{ confirm }}>
      {children}
      {dialog && (
        <div
          className="fixed inset-0 z-[65] flex items-center justify-center p-4 backdrop-blur-xs"
          style={{ backgroundColor: 'var(--bg-backdrop)' }}
          onClick={(e) => {
            if (e.target === e.currentTarget) closeWith(false);
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
        >
          <div className="relative w-full max-w-md rounded-2xl ui-modal shadow-2xl overflow-hidden animate-pop-in">
            <div className="p-5 flex items-start gap-3.5">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${meta.iconBox}`}>
                <Icon className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 id="confirm-dialog-title" className="text-sm font-bold text-ink leading-snug">
                  {dialog.title}
                </h3>
                <p className="mt-1.5 text-xs text-ink-secondary leading-relaxed whitespace-pre-line break-words">
                  {dialog.message}
                </p>
              </div>
              <button
                type="button"
                onClick={() => closeWith(false)}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors shrink-0"
                title="Закрыть"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 py-3.5 border-t border-edge bg-surface-subtle flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => closeWith(false)}
                className="whitespace-nowrap h-9 px-4 rounded-xl text-xs btn-secondary transition-all"
              >
                {dialog.cancelText}
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => closeWith(true)}
                className={`whitespace-nowrap h-9 px-4 rounded-xl text-xs transition-all cursor-pointer ${meta.confirmBtn}`}
              >
                {dialog.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    return async (opts) => window.confirm(typeof opts === 'string' ? opts : opts?.message || 'Подтвердить?');
  }
  return ctx.confirm;
}
