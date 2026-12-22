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
import { useStoreLanguage } from '../../context/StoreLanguageContext'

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
  const { t } = useStoreLanguage()
  useDocumentTitle(t('adminPlan'))
  const { store, storeId, settings } = useStoreSettingsContext()
  const { data: usage, loading, error, refresh } = useAsyncData(
    () => (storeId ? fetchStoreUsage(storeId) : Promise.resolve(null)),
    [storeId],
  )

  const currentPlan = getPlan(store?.plan ?? 'free')
  const storeName = settings?.store_name || store?.name || t('adminYourStore')
  const storeSlug = store?.slug || ''

  return (
    <div>
      <PageHeader
        eyebrow={t('adminPlanLabel')}
        title={t('adminPlan')}
        description={t('adminPlanPageDesc')}
        actions={
          <Link to="/admin/settings" className={buttonStyles({ variant: 'admin-secondary', shape: 'rounded', size: 'sm' })}>
            {t('adminCustomizeStore')}
          </Link>
        }
      />

      {error && (
        <Alert tone="error" className="mt-5" title={t('adminUsageCouldNotLoad')}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <Button variant="admin-secondary" size="sm" shape="rounded" onClick={refresh}>{t('adminTryAgain')}</Button>
          </div>
        </Alert>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.1fr_1fr]">
        <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-steel">{t('adminCurrentPlan')}</p>
              <div className="mt-2 flex items-center gap-2">
                <h2 className="font-display text-2xl font-semibold text-navy">{currentPlan.name}</h2>
                <Badge tone={currentPlan.key === 'pro' ? 'brand' : currentPlan.key === 'starter' ? 'info' : 'neutral'}>
                  {currentPlan.priceLabel}
                </Badge>
              </div>
              <p className="mt-2 text-sm leading-6 text-steel">
                {t('adminPlanLimitsApplied')}
              </p>
            </div>
            <div className="rounded-xl border border-brand/15 bg-brand/5 px-4 py-3">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-brand">{t('adminManualUpgrade')}</p>
              <p className="mt-1 text-xs leading-5 text-steel">{t('adminManualUpgradeHint')}</p>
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
                <UsageRow label={t('adminActiveProducts')} used={usage.activeProducts} limit={store.max_products} />
                <UsageRow label={t('adminOrdersThisMonth')} used={usage.ordersThisMonth} limit={store.max_orders_per_month} />
                <UsageRow label={t('adminImages')} used={usage.images} limit={store.max_images} />
                <UsageRow label={t('adminCategories')} used={usage.categories} limit={store.max_categories} />
              </>
            )}
          </div>

          <div className="mt-5 rounded-lg bg-frost/35 px-4 py-3 text-xs leading-5 text-steel">
            <p><span className="font-semibold text-navy">{t('adminStoreLabel')}</span> {storeName} <span className="text-steel/70">(/s/{storeSlug})</span></p>
            <p className="mt-1">{t('adminUpgradeRequestHint')}</p>
          </div>
        </section>

        <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <SparklesIcon className="h-4 w-4 text-brand" />
            <h2 className="font-display text-lg font-semibold text-navy">{t('adminAvailablePlans')}</h2>
          </div>
          <div className="mt-4 space-y-3">
            {PLANS.map((plan) => {
              const current = plan.key === currentPlan.key
              const planLabelKey = plan.key === 'free' ? 'adminPlanFree' : plan.key === 'starter' ? 'adminPlanStarter' : 'adminPlanPro'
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
                        <p className="font-semibold text-navy">{t(planLabelKey)}</p>
                        {current && <Badge tone="brand">{t('adminCurrent')}</Badge>}
                      </div>
                      <p className="mt-1 text-sm font-semibold text-brand">
                        {plan.priceDzd.toLocaleString('en-US')} {t('adminDzdPerMonth')}
                      </p>
                    </div>
                    {!current && plan.key !== 'free' && (
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={whatsappUpgradeUrl(message)}
                          target="_blank"
                          rel="noreferrer"
                          className={buttonStyles({ variant: 'admin', shape: 'rounded', size: 'sm' })}
                        >
                          <ExternalLinkIcon className="h-4 w-4" /> {t('adminWhatsApp')}
                        </a>
                        <a
                          href={mailtoUpgradeUrl(message)}
                          className={buttonStyles({ variant: 'admin-secondary', shape: 'rounded', size: 'sm' })}
                        >
                          <MailIcon className="h-4 w-4" /> {t('adminEmail')}
                        </a>
                      </div>
                    )}
                  </div>
                  <ul className="mt-3 grid gap-1.5 text-xs text-steel sm:grid-cols-2">
                    <li className="flex items-center gap-2"><CheckCircleIcon className="h-3.5 w-3.5 text-success" />{t('adminProductsPerPlan', { count: plan.maxProducts })}</li>
                    <li className="flex items-center gap-2"><CheckCircleIcon className="h-3.5 w-3.5 text-success" />{t('adminOrdersPerMonth', { count: plan.maxOrdersPerMonth })}</li>
                    <li className="flex items-center gap-2"><CheckCircleIcon className="h-3.5 w-3.5 text-success" />{t('adminImagesLimit', { count: plan.maxImages })}</li>
                    <li className="flex items-center gap-2"><CheckCircleIcon className="h-3.5 w-3.5 text-success" />{t('adminCategoriesLimit', { count: plan.maxCategories })}</li>
                    <li className="flex items-center gap-2"><CheckCircleIcon className="h-3.5 w-3.5 text-success" />{plan.customerEmails ? t('adminCustomerEmails') : t('adminNoCustomerEmails')}</li>
                    <li className="flex items-center gap-2"><CheckCircleIcon className="h-3.5 w-3.5 text-success" />{plan.customDomain ? t('adminCustomDomainFeature') : t('adminNoCustomDomain')}</li>
                    <li className="flex items-center gap-2"><CheckCircleIcon className="h-3.5 w-3.5 text-success" />{plan.showBranding ? t('adminBrandingShown') : t('adminBrandingRemoved')}</li>
                  </ul>
                </div>
              )
            })}
          </div>
          <p className="mt-4 text-[0.7rem] leading-5 text-steel">
            <CreditCardIcon className="mr-1 inline h-3.5 w-3.5" />
            {t('adminPlanFooterNote')}
          </p>
        </section>
      </div>
    </div>
  )
}
