import React from 'react';

/**
 * Базовый блок-заглушка для состояний загрузки (Skeleton).
 * Поддерживает варианты: 'line' | 'rect' | 'circle'.
 */
export function Skeleton({
  variant = 'line',
  className = '',
  width,
  height,
}) {
  const base = 'skeleton-shimmer shrink-0';
  const radius =
    variant === 'circle'
      ? 'rounded-full'
      : variant === 'rect'
      ? 'rounded-xl'
      : 'rounded-lg h-3.5';

  const style = {};
  if (width) style.width = width;
  if (height) style.height = height;

  return (
    <div
      aria-hidden="true"
      className={`${base} ${radius} ${className}`}
      style={style}
    />
  );
}

/**
 * Карточка-заглушка для сеток коммутаторов / серверов / виджетов дашборда.
 */
export function SkeletonCard({ lines = 3, className = '' }) {
  return (
    <div className={`ui-card rounded-2xl p-4 space-y-3 ${className}`} aria-hidden="true">
      <div className="flex items-center gap-3">
        <Skeleton variant="rect" className="w-10 h-10" />
        <div className="flex-1 space-y-2">
          <Skeleton className="w-2/3 h-4" />
          <Skeleton className="w-1/3 h-3" />
        </div>
      </div>
      <div className="space-y-2 pt-1">
        {Array.from({ length: lines }).map((_, idx) => (
          <Skeleton
            key={idx}
            className={idx === lines - 1 ? 'w-3/4 h-3' : 'w-full h-3'}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Таблица-заглушка для списков IPAM, аудита, пользователей, кабельного журнала.
 */
export function SkeletonTable({ rows = 5, cols = 4, className = '' }) {
  return (
    <div className={`ui-card rounded-2xl overflow-hidden ${className}`} aria-hidden="true">
      <div className="px-4 py-3 border-b border-edge bg-surface-subtle flex items-center gap-4">
        {Array.from({ length: cols }).map((_, c) => (
          <Skeleton key={c} className="h-3 flex-1 max-w-[140px]" />
        ))}
      </div>
      <div className="divide-y divide-edge">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="px-4 py-3.5 flex items-center gap-4">
            {Array.from({ length: cols }).map((_, c) => (
              <Skeleton
                key={c}
                className={`h-3.5 flex-1 ${c === 0 ? 'max-w-[180px]' : c === cols - 1 ? 'max-w-[80px]' : ''}`}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export default Skeleton;
