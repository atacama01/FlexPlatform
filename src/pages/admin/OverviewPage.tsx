import { Link } from 'react-router-dom'
import { StatCard } from '../../components/admin/StatCard'
import { Alert } from '../../components/ui/Alert'
import { OrderStatusBadge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { PageHeader } from '../../components/ui/PageHeader'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import {
  CheckCircleIcon,
  ClipboardListIcon,
  CreditCardIcon,
  PackageIcon,
  RefreshIcon,
  SparklesIcon,
  StoreIcon,
  TruckIcon,
  XCircleIcon,
} from '../../components/ui/icons'
import { useStoreSettingsContext } from '../../context/StoreSettingsContext'
import { useAsyncData } from '../../hooks/useAsyncData'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { formatDateTime, formatDzd } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { cn } from '../../lib/utils'
import type { Order } from '../../types/domain'
import { useStoreLanguage } from '../../context/StoreLanguageContext'

interface OverviewData {
  newOrders: number
  totalOrders: number
  activeProducts: number
  lowStock: number
  deliveredSales: number
  recentOrders: Order[]
  shippingConfigured: number
}

async function loadOverview(storeId: string | null): Promise<OverviewData> {
  const [
    newOrdersResult,
    totalOrdersResult,
    activeProductsResult,
    lowStockResult,
    deliveredResult,
    recentResult,
    shippingResult,
  ] = await Promise.all([
    supabase
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('store_id', storeId ?? '')
      .eq('status', 'NEW'),
    supabase.from('orders').select('id', { count: 'exact', head: true }).eq('store_id', storeId ?? ''),
    supabase
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('store_id', storeId ?? '')
      .eq('is_active', true),
    supabase
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('store_id', storeId ?? '')
      .eq('is_active', true)
      .lte('stock_quantity', 5),
    supabase.from('orders').select('total_dzd').eq('store_id', storeId ?? '').eq('status', 'DELIVERED'),
    supabase
      .from('orders')
      .select('*')
      .eq('store_id', storeId ?? '')
      .order('created_at', { ascending: false })
      .limit(6),
    supabase
      .from('shipping_rates')
      .select('wilaya_code, home_fee_dzd, pickup_fee_dzd')
      .eq('store_id', storeId ?? ''),
  ])

  const failure =
    newOrdersResult.error ||
    totalOrdersResult.error ||
    activeProductsResult.error ||
    lowStockResult.error ||
    deliveredResult.error ||
    recentResult.error ||
    shippingResult.error

  if (failure) throw new Error(failure.message)

  const shippingConfigured = (shippingResult.data || []).filter(
    (rate) =>
      rate.home_fee_dzd !== null || rate.pickup_fee_dzd !== null,
  ).length

  return {
    newOrders: newOrdersResult.count || 0,
    totalOrders: totalOrdersResult.count || 0,
    activeProducts: activeProductsResult.count || 0,
    lowStock: lowStockResult.count || 0,
    deliveredSales: (deliveredResult.data || []).reduce(
      (sum, order) => sum + (order.total_dzd || 0),
      0,
    ),
    recentOrders: (recentResult.data || []) as Order[],
    shippingConfigured,
  }
}

function ChecklistItem({
  done,
  title,
  description,
  link,
}: {
  done: boolean
  title: string
  description: string
  link: string
}) {
  const { t } = useStoreLanguage()
  return (
    <li className="flex items-start gap-3 py-3">
      <span
        className={cn(
          'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
          done
            ? 'border-brand/30 bg-brand/10 text-brand'
            : 'border-edge bg-paper text-steel/80',
        )}
      >
        {done ? (
          <CheckCircleIcon className="h-4 w-4" />
        ) : (
          <XCircleIcon className="h-4 w-4" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-navy">{title}</p>
        <p className="mt-0.5 text-xs leading-5 text-steel">{description}</p>
      </div>
      {!done && (
        <Link
          to={link}
          className="shrink-0 text-xs font-semibold text-brand hover:underline"
        >
          {t('adminFix')}
        </Link>
      )}
    </li>
  )
}

export function OverviewPage() {
  const { t } = useStoreLanguage()
  useDocumentTitle('Dashboard')
  const { settings, store, storeId, storeSlug, loading: settingsLoading, error: settingsError, refresh: refreshSettings } =
    useStoreSettingsContext()
  const { data, loading, error, refresh } = useAsyncData(
    () => loadOverview(storeId),
    [storeId],
  )

  const shippingEnabled = Boolean(
    settings?.home_delivery_enabled || settings?.pickup_point_enabled,
  )
  const profileComplete = Boolean(
    settings?.store_description.trim() && settings.contact_phone,
  )

  return (
    <div>
      <PageHeader
        eyebrow={t('adminOverview')}
        title={settings ? t('adminWelcome', { name: settings.store_name }) : t('adminDashboard')}
        description={t('adminOverviewDesc')}
        actions={
          <Button
            variant="admin-secondary"
            shape="rounded"
            size="sm"
            onClick={() => {
              refresh()
              refreshSettings()
            }}
            loading={loading}
          >
            <RefreshIcon className="h-4 w-4" />
            {t('adminRefresh')}
          </Button>
        }
      />

      {error && (
        <Alert tone="error" className="mt-5" title={t('adminDashboardLoadError')}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <Button variant="admin-secondary" size="sm" shape="rounded" onClick={refresh}>
              {t('adminTryAgain')}
            </Button>
          </div>
        </Alert>
      )}

      {settingsError && (
        <Alert tone="warning" className="mt-5" title={t('adminSettingsLoadError')}>
          {settingsError}
        </Alert>
      )}

      <section className="admin-hero upgrade-banner mt-5 overflow-hidden rounded-xl border p-5 shadow-sm">
        <span className="admin-hero-orb" aria-hidden="true" />
        <span className="admin-hero-orb admin-hero-orb-secondary" aria-hidden="true" />
        <div className="admin-hero-content flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand/15 text-brand">
                <SparklesIcon className="h-4 w-4" />
              </span>
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-brand">
                {t('adminYourPlan')}
              </p>
            </div>
            <h2 className="mt-3 font-display text-xl font-semibold text-navy">
              {store
                ? t(store.plan === 'free' ? 'adminPlanFree' : store.plan === 'starter' ? 'adminPlanStarter' : 'adminPlanPro')
                : t('adminGrowStore')}
            </h2>
            <p className="mt-1 text-sm leading-6 text-steel">
              {store
                ? t('adminPlanUsage', {
                    products: data?.activeProducts ?? 0,
                    maxProducts: store.max_products,
                    orders: data?.totalOrders ?? 0,
                  })
                : t('adminChoosePlanBranding')}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/admin/plan"
              className="inline-flex items-center gap-2 rounded-lg bg-brand-surface px-4 py-2 text-xs font-semibold text-brand-contrast transition-colors hover:bg-brand-surface-hover"
            >
              <SparklesIcon className="h-4 w-4" /> {t('adminViewPlans')}
            </Link>
            <Link
              to="/admin/customization"
              className="inline-flex items-center gap-2 rounded-lg border border-edge bg-raised/80 px-4 py-2 text-xs font-semibold text-navy transition-colors hover:bg-raised"
            >
              {t('adminCustomizeStore')}
            </Link>
          </div>
        </div>
      </section>

      {loading && !data ? (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-32 rounded-xl bg-frost" />
          ))}
        </div>
      ) : data ? (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Link to="/admin/orders?status=NEW" className="block">
              <StatCard
                label={t('adminNewOrders')}
                value={data.newOrders}
                hint={t(data.totalOrders === 1 ? 'adminOrdersInTotalOne' : 'adminOrdersInTotal', { count: data.totalOrders })}
                icon={<ClipboardListIcon className="h-4 w-4" />}
                className="h-full transition-shadow hover:shadow-md"
              />
            </Link>
            <Link to="/admin/products" className="block">
              <StatCard
                label={t('adminActiveProducts')}
                value={data.activeProducts}
                hint={
                  data.lowStock > 0
                    ? t('adminLowStock', { count: data.lowStock })
                    : t('adminStockHealthy')
                }
                icon={<PackageIcon className="h-4 w-4" />}
                className="h-full transition-shadow hover:shadow-md"
              />
            </Link>
            <Link to="/admin/shipping" className="block">
              <StatCard
                label={t('adminShippingConfigured')}
                value={`${data.shippingConfigured}/69`}
                hint={t('adminShippingConfiguredHint')}
                icon={<TruckIcon className="h-4 w-4" />}
                className="h-full transition-shadow hover:shadow-md"
              />
            </Link>
            <StatCard
              label={t('adminDeliveredSales')}
              value={formatDzd(data.deliveredSales)}
              hint={t('adminDeliveredSalesHint')}
              icon={<CreditCardIcon className="h-4 w-4" />}
            />
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-[1.5fr_1fr]">
            <section className="admin-panel rounded-xl border border-edge bg-paper shadow-sm">
              <div className="flex items-center justify-between gap-3 border-b border-edge px-5 py-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-navy">
                    {t('adminRecentOrders')}
                  </h2>
                  <p className="text-xs text-steel">{t('adminRecentOrdersHint')}</p>
                </div>
                <Link
                  to="/admin/orders"
                  className="text-xs font-semibold text-brand hover:underline"
                >
                  {t('adminViewAll')}
                </Link>
              </div>

              {data.recentOrders.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    icon={<ClipboardListIcon className="h-5 w-5" />}
                    title={t('adminNoOrdersYet')}
                    description={t('adminNoOrdersYetDesc')}
                    className="border-edge bg-frost/40 py-10"
                  />
                </div>
              ) : (
                <ul className="divide-y divide-edge/60">
                  {data.recentOrders.map((order) => (
                    <li key={order.id}>
                      <Link
                        to={`/admin/orders/${order.id}`}
                        className="admin-row-link flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 transition-colors hover:bg-frost/40"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-navy">
                              {order.order_number}
                            </span>
                            <OrderStatusBadge status={order.status} />
                          </div>
                          <p className="mt-1 truncate text-sm text-navy">
                            {order.customer_name}
                            <span className="text-steel/80"> · </span>
                            <span className="text-xs text-steel">
                              {order.wilaya_name}, {order.commune}
                            </span>
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-semibold text-navy">
                            {formatDzd(order.total_dzd)}
                          </p>
                          <p className="text-[0.68rem] text-steel">
                            {formatDateTime(order.created_at)}
                          </p>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="admin-panel rounded-xl border border-edge bg-paper shadow-sm">
              <div className="border-b border-edge px-5 py-4">
                <h2 className="font-display text-lg font-semibold text-navy">
                  {t('adminStoreReadiness')}
                </h2>
                <p className="text-xs text-steel">
                  {t('adminStoreReadinessHint')}
                </p>
              </div>
              {settingsLoading || !settings ? (
                <div className="space-y-3 p-5">
                  {Array.from({ length: 4 }).map((_, index) => (
                    <Skeleton key={index} className="h-12 rounded-lg bg-frost/60" />
                  ))}
                </div>
              ) : (
                <ul className="divide-y divide-edge/60 px-5">
                  <ChecklistItem
                    done={data.activeProducts > 0}
                    title={t('adminAddProductTask')}
                    description={t('adminAddProductTaskHint')}
                    link="/admin/products/new"
                  />
                  <ChecklistItem
                    done={data.shippingConfigured > 0}
                    title={t('adminSetDeliveryFees')}
                    description={t('adminWilayaCoverageHint', { count: data.shippingConfigured })}
                    link="/admin/shipping"
                  />
                  <ChecklistItem
                    done={shippingEnabled}
                    title={t('adminEnableDeliveryMethod')}
                    description={t('adminEnableDeliveryMethodHint')}
                    link="/admin/settings"
                  />
                  <ChecklistItem
                    done
                    title={t('adminCodReady')}
                    description={t('adminCodReadyHint')}
                    link="/admin/settings?tab=delivery"
                  />
                  <ChecklistItem
                    done={profileComplete}
                    title={t('adminCompleteStoreDetails')}
                    description={t('adminCompleteStoreDetailsHint')}
                    link="/admin/settings"
                  />
                  <ChecklistItem
                    done={settings.is_open}
                    title={t('adminOpenStore')}
                    description={t('adminOpenStoreHint')}
                    link="/admin/settings"
                  />
                </ul>
              )}
              <div className="border-t border-edge/60 px-5 py-4">
                <Link
                  to={storeSlug === 'flex-store' ? '/' : `/s/${storeSlug}`}
                  className="inline-flex items-center gap-2 text-xs font-semibold text-brand hover:underline"
                >
                  <StoreIcon className="h-4 w-4" />
                  {t('adminOpenStorefront')}
                </Link>
              </div>
            </section>
          </div>
        </>
      ) : null}
    </div>
  )
}
