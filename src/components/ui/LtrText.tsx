import type { ReactNode } from 'react'
import { formatDzd } from '../../lib/format'
import { cn } from '../../lib/utils'

/** Renders text with left-to-right direction/isolation.
 *  Prevents numbers (prices, phones, order IDs) from reordering in RTL layouts. */
export function LtrText({
  children,
  className,
  as: Tag = 'bdi',
}: {
  children: ReactNode
  className?: string
  as?: 'bdi' | 'span'
}) {
  return (
    <Tag dir="ltr" className={cn('inline', className)}>
      {children}
    </Tag>
  )
}

export function Money({
  value,
  className,
}: {
  value: number | null | undefined
  className?: string
}) {
  return (
    <LtrText className={cn('tabular-nums whitespace-nowrap', className)}>
      {formatDzd(value)}
    </LtrText>
  )
}
