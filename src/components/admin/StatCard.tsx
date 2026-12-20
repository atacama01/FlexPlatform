import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'

export function StatCard({
  label,
  value,
  hint,
  icon,
  className,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  icon?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'admin-panel admin-stat rounded-xl border border-edge bg-paper p-5 shadow-sm',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-[0.72rem] font-semibold uppercase tracking-[0.12em] text-steel">
          {label}
        </p>
        {icon && (
          <span className="admin-stat-icon flex h-9 w-9 items-center justify-center rounded-lg bg-brand/10 text-brand">
            {icon}
          </span>
        )}
      </div>
      <p className="mt-3 font-display text-3xl font-semibold tracking-tight text-navy">
        {value}
      </p>
      {hint && <p className="mt-1.5 text-xs leading-5 text-steel">{hint}</p>}
    </div>
  )
}
