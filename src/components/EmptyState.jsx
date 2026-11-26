import React from 'react';
import { HelpCircle } from 'lucide-react';

/**
 * Reusable EmptyState component for lists, cards, and main view panels.
 */
export function EmptyState({
  icon: Icon = HelpCircle,
  title = 'Нет данных',
  description,
  action,
  secondaryAction,
  compact = false,
  theme = 'dark',
  className = ''
}) {
  const isLight = theme === 'light';

  if (compact) {
    return (
      <div
        className={`p-6 text-center border border-dashed border-edge-strong rounded-2xl bg-surface-subtle transition-all ${className}`}
      >
        <div className="w-10 h-10 rounded-xl mx-auto mb-2.5 flex items-center justify-center bg-blue-500/10 text-blue-500 dark:text-blue-400">
          <Icon className="w-5 h-5" />
        </div>
        <p className="text-xs font-semibold text-ink leading-snug">
          {title}
        </p>
        {description && (
          <p className="text-[11px] text-ink-muted mt-1 max-w-xs mx-auto leading-relaxed">
            {description}
          </p>
        )}
        {(action || secondaryAction) && (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            {action && (
              <button
                type="button"
                onClick={action.onClick}
                className="whitespace-nowrap h-8 px-3 btn-primary text-xs rounded-xl flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
              >
                {action.icon && <action.icon className="w-3.5 h-3.5" />}
                <span>{action.label}</span>
              </button>
            )}
            {secondaryAction && (
              <button
                type="button"
                onClick={secondaryAction.onClick}
                className="whitespace-nowrap h-8 px-3 btn-secondary text-xs rounded-xl transition-all cursor-pointer"
              >
                {secondaryAction.label}
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  // Full-size view empty state
  return (
    <div
      className={`min-h-[20rem] flex flex-col items-center justify-center border border-dashed border-edge-strong rounded-2xl p-8 text-center ui-card transition-all ${className}`}
    >
      <div className="w-14 h-14 rounded-2xl flex items-center justify-center mb-4 bg-gradient-to-br from-blue-500/10 to-indigo-500/10 border border-blue-500/20 text-blue-500 dark:text-blue-400 shadow-sm animate-pop-in">
        <Icon className="w-7 h-7" />
      </div>
      <h3 className="text-base font-semibold text-ink mb-1">
        {title}
      </h3>
      {description && (
        <p className="text-xs text-ink-muted max-w-md leading-relaxed">
          {description}
        </p>
      )}
      {(action || secondaryAction) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {action && (
            <button
              type="button"
              onClick={action.onClick}
              className="whitespace-nowrap h-9 px-4 btn-primary text-xs rounded-xl flex items-center gap-2 transition-all cursor-pointer shadow-sm"
            >
              {action.icon && <action.icon className="w-4 h-4" />}
              <span>{action.label}</span>
            </button>
          )}
          {secondaryAction && (
            <button
              type="button"
              onClick={secondaryAction.onClick}
              className="whitespace-nowrap h-9 px-4 btn-secondary text-xs rounded-xl transition-all cursor-pointer"
            >
              {secondaryAction.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default EmptyState;
