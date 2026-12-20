import type { ReactNode } from 'react'
import { ORDER_STATUS_LABELS } from '../../lib/orders'
import { cn } from '../../lib/utils'
import type { OrderStatus } from '../../types/domain'

export type BadgeTone =
  | 'neutral'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'brand'

const tones: Record<BadgeTone, string> = {
  neutral: 'bg-frost/60 text-navy border-edge',
  success: 'bg-success-soft text-success border-success/30',
  warning: 'bg-warning-soft text-warning border-warning/40',
  danger: 'bg-danger-soft text-danger border-danger/30',
  info: 'bg-info-soft text-info border-info/30',
  brand: 'bg-brand/10 text-brand border-brand/30',
}

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode
  tone?: BadgeTone
  className?: string
}) {
  return (
    <span
      className={cn(
        'ui-badge inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[0.7rem] font-semibold leading-5',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

const statusTone: Record<OrderStatus, BadgeTone> = {
  NEW: 'info',
  CONFIRMED: 'brand',
  PROCESSING: 'warning',
  SHIPPED: 'warning',
  DELIVERED: 'success',
  CANCELLED: 'danger',
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge tone={statusTone[status]}>{ORDER_STATUS_LABELS[status]}</Badge>
}
