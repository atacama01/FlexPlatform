import { Link } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button, buttonStyles } from '../../components/ui/Button'
import { PageHeader } from '../../components/ui/PageHeader'
import { Skeleton } from '../../components/ui/Skeleton'
import { CheckCircleIcon, CreditCardIcon, ExternalLinkIcon, MailIcon, SparklesIcon } from '../../components/ui/icons'
import { useStoreSettingsContext } from '../../context/StoreSettingsContext'
import { useAsyncData } from '../../hooks/useAsyncData'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { fetchStoreUsage } from '../../lib/limits'
import { getPlan, PLANS } from '../../lib/plans'
import { buildUpgradeMessage, mailtoUpgradeUrl, whatsappUpgradeUrl } from '../../lib/upgrade'
import { cn } from '../../lib/utils'

function UsageRow({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = Math.min(100, Math.round((used / Math.max(limit, 1)) * 100))
  const near = pct >= 80
  const full = used >= limit
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-3 text-xs">
        <span className="font-medium text-navy">{label}</span>
        <span className={cn('tabular-nums', full ? 'font-semibold text-danger' : near ? 'font-semibold text-warning' : 'text-steel')}>
          {used} / {limit}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-frost">
        <div
          className={cn('h-full rounded-full transition-all', full ? 'bg-danger' : near ? 'bg-warning' : 'bg-brand')}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}

export function PlanPage() {
  useDocumentTitle('Plan & upgrade')
  const { store, storeId, settings } = useStoreSettingsContext()
  const { data: usage, loading, error, refresh } = useAsyncData(
    () => (storeId ? fetchStoreUsage(storeId) : Promise.resolve(null)),
    [storeId],
  )

  const currentPlan = getPlan(store?.plan ?? 'free')
  const storeName = settings?.store_name || store?.name || 'Your store'
  const storeSlug = store?.slug || ''

  return (
    <div>
      <PageHeader
        eyebrow="Plan"
        title="Plan & upgrade"
        description="See your current limits and request a manual upgrade when your store grows."
        actions={
          <Link to="/admin/settings" className={buttonStyles({ variant: 'admin-secondary', shape: 'rounded', size: 'sm' })}>
            Customize store
          </Link>
        }
      />

      {error && (
        <Alert tone="error" className="mt-5" title="Usage could not be loaded">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <Button variant="admin-secondary" size="sm" shape="rounded" onClick={refresh}>Try again</Button>
          </div>
        </Alert>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.1fr_1fr]">
        <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-steel">Current plan</p>
              <div className="mt-2 flex items-center gap-2">
                <h2 className="font-display text-2xl font-semibold text-navy">{currentPlan.name}</h2>
                <Badge tone={currentPlan.key === 'pro' ? 'brand' : currentPlan.key === 'starter' ? 'info' : 'neutral'}>
                  {currentPlan.priceLabel}
                </Badge>
              </div>
              <p className="mt-2 text-sm leading-6 text-steel">
                Limits are applied automatically. When you reach a limit, creating more items is blocked until you upgrade.
              </p>
            </div>
            <div className="rounded-xl border border-brand/15 bg-brand/5 px-4 py-3">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-brand">Manual upgrade</p>
              <p className="mt-1 text-xs leading-5 text-steel">Pay by CCP / Baridimob / bank transfer, then Flex Store activates your plan.</p>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            {loading || !usage || !store ? (
              <>
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </>
            ) : (
              <>
                <UsageRow label="Active products" used={usage.activeProducts} limit={store.max_products} />
                <UsageRow label="Orders this month" used={usage.ordersThisMonth} limit={store.max_orders_per_month} />
                <UsageRow label="Images" used={usage.images} limit={store.max_images} />
                <UsageRow label="Categories" used={usage.categories} limit={store.max_categories} />
              </>
            )}
          </div>

          <div className="mt-5 rounded-lg bg-frost/35 px-4 py-3 text-xs leading-5 text-steel">
            <p><span className="font-semibold text-navy">Store:</span> {storeName} <span className="text-steel/70">(/s/{storeSlug})</span></p>
            <p className="mt-1">Need a higher limit now? Request an upgrade and we’ll confirm after payment.</p>
          </div>
        </section>

        <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <SparklesIcon className="h-4 w-4 text-brand" />
            <h2 className="font-display text-lg font-semibold text-navy">Available plans</h2>
          </div>
          <div className="mt-4 space-y-3">
            {PLANS.map((plan) => {
              const current = plan.key === currentPlan.key
              const message = buildUpgradeMessage({
                storeName,
                storeSlug,
                currentPlan: currentPlan.key,
                requestedPlan: plan.key,
              })
              return (
                <div key={plan.key} className={cn('admin-panel rounded-xl border p-4', current && 'admin-plan-current', current ? 'border-brand/30 bg-brand/[0.04]' : 'border-edge bg-paper')}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-semibold text-navy">{plan.name}</p>
                        {current && <Badge tone="brand">Current</Badge>}
                      </div>
                      <p className="mt-1 text-sm font-semibold text-brand">{plan.priceLabel}</p>
                    </div>
                    {!current && plan.key !== 'free' && (
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={whatsappUpgradeUrl(message)}
                          target="_blank"
                          rel="noreferrer"
                          className={buttonStyles({ variant: 'admin', shape: 'rounded', size: 'sm' })}
                        >
                          <ExternalLinkIcon className="h-4 w-4" /> WhatsApp
                        </a>
                        <a
                          href={mailtoUpgradeUrl(message)}
                          className={buttonStyles({ variant: 'admin-secondary', shape: 'rounded', size: 'sm' })}
                        >
                          <MailIcon className="h-4 w-4" /> Email
                        </a>
                      </div>
                    )}
                  </div>
                  <ul className="mt-3 grid gap-1.5 text-xs text-steel sm:grid-cols-2">
                    <li className="flex items-center gap-2"><CheckCircleIcon className="h-3.5 w-3.5 text-success" />{plan.maxProducts} active products</li>
                    <li className="flex items-center gap-2"><CheckCircleIcon className="h-3.5 w-3.5 text-success" />{plan.maxOrdersPerMonth} orders / month</li>
                    <li className="flex items-center gap-2"><CheckCircleIcon className="h-3.5 w-3.5 text-success" />{plan.maxImages} images</li>
                    <li className="flex items-center gap-2"><CheckCircleIcon className="h-3.5 w-3.5 text-success" />{plan.maxCategories} categories</li>
                    <li className="flex items-center gap-2"><CheckCircleIcon className="h-3.5 w-3.5 text-success" />{plan.customerEmails ? 'Customer confirmation emails' : 'No customer confirmation emails'}</li>
                    <li className="flex items-center gap-2"><CheckCircleIcon className="h-3.5 w-3.5 text-success" />{plan.showBranding ? 'Powered by Flex Store badge' : 'Remove Flex Store badge'}</li>
                  </ul>
                </div>
              )
            })}
          </div>
          <p className="mt-4 text-[0.7rem] leading-5 text-steel">
            <CreditCardIcon className="mr-1 inline h-3.5 w-3.5" />
            Upgrades are activated manually by Flex Store after payment confirmation. Limits/prices shown here are the source of truth.
          </p>
        </section>
      </div>
    </div>
  )
}
