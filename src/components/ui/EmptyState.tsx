import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode
  title: string
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'ui-empty flex flex-col items-center justify-center rounded-2xl border border-dashed border-edge bg-paper/60 px-6 py-14 text-center',
        className,
      )}
    >
      {icon && (
        <div className="ui-empty-icon mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-frost/70 text-brand">
          {icon}
        </div>
      )}
      <h2 className="font-display text-xl font-semibold text-navy">{title}</h2>
      {description && (
        <p className="mt-2 max-w-md text-sm leading-6 text-steel">{description}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
