import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'
import { AlertTriangleIcon, CheckCircleIcon, InfoIcon } from './icons'

type AlertTone = 'info' | 'success' | 'warning' | 'error'

const alertStyles: Record<AlertTone, string> = {
  info: 'border-info/30 bg-info-soft text-info',
  success: 'border-success/30 bg-success-soft text-success',
  warning: 'border-warning/40 bg-warning-soft text-warning',
  error: 'border-danger/30 bg-danger-soft text-danger',
}

const icons: Record<AlertTone, typeof InfoIcon> = {
  info: InfoIcon,
  success: CheckCircleIcon,
  warning: AlertTriangleIcon,
  error: AlertTriangleIcon,
}

export function Alert({
  tone = 'info',
  title,
  children,
  className,
}: {
  tone?: AlertTone
  title?: ReactNode
  children?: ReactNode
  className?: string
}) {
  const Icon = icons[tone]
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'ui-alert flex items-start gap-3 rounded-xl border px-4 py-3 text-sm leading-6',
        alertStyles[tone],
        className,
      )}
    >
      <Icon className="mt-0.5 h-5 w-5 shrink-0" />
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? 'mt-0.5' : undefined}>{children}</div>}
      </div>
    </div>
  )
}
