import type { ReactNode } from 'react'
import { Money } from '../ui/LtrText'
import { useStoreLanguage } from '../../context/StoreLanguageContext'
import { cn } from '../../lib/utils'

export function PriceSummary({
  subtotal,
  shipping,
  total,
  footer,
  note,
  className,
}: {
  subtotal: number
  shipping: number | null
  total: number | null
  footer?: ReactNode
  note?: ReactNode
  className?: string
}) {
  const { t } = useStoreLanguage()

  return (
    <div className={cn('surface p-5 sm:p-6', className)}>
      <h2 className="font-display text-xl font-semibold text-navy">{t('orderSummary')}</h2>
      <dl className="mt-5 space-y-3 text-sm">
        <div className="flex items-center justify-between gap-4">
          <dt className="text-steel">{t('subtotal')}</dt>
          <dd className="font-medium text-navy"><Money value={subtotal} /></dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt className="text-steel">{t('delivery')}</dt>
          <dd className="font-medium text-navy">
            {shipping === null ? (
              <span className="text-xs font-normal text-steel">
                {t('calculatedAtCheckout')}
              </span>
            ) : (
              <Money value={shipping} />
            )}
          </dd>
        </div>
        <div className="border-t border-edge pt-3.5">
          <div className="flex items-center justify-between gap-4">
            <dt className="font-semibold text-navy">{t('total')}</dt>
            <dd className="font-display text-xl font-semibold text-navy">
              {total === null ? '—' : <Money value={total} />}
            </dd>
          </div>
        </div>
      </dl>
      {note && <div className="mt-4 text-xs leading-5 text-steel">{note}</div>}
      {footer && <div className="mt-6">{footer}</div>}
    </div>
  )
}
