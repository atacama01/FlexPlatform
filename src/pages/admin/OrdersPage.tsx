import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { OrderStatusBadge } from '../../components/ui/Badge'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'
import { Skeleton } from '../../components/ui/Skeleton'
import {
  ChevronRightIcon,
  ClipboardListIcon,
  RefreshIcon,
  SearchIcon,
  XIcon,
} from '../../components/ui/icons'
import { useStoreSettingsContext } from '../../context/StoreSettingsContext'
import { useAsyncData } from '../../hooks/useAsyncData'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { formatDateTime, formatDzd } from '../../lib/format'
import { ORDER_STATUSES, ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS } from '../../lib/orders'
import { supabase } from '../../lib/supabase'
import { cn, foldText } from '../../lib/utils'
import type { Order, OrderStatus } from '../../types/domain'

const PAGE_LIMIT = 200

async function loadOrders(storeId: string | null): Promise<Order[]> {
  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .eq('store_id', storeId ?? '')
    .order('created_at', { ascending: false })
    .limit(PAGE_LIMIT)

  if (error) throw new Error(error.message)
  return (data || []) as Order[]
}

export function OrdersPage() {
  useDocumentTitle('Orders')
  const [searchParams, setSearchParams] = useSearchParams()
  const initialStatus = searchParams.get('status')
  const [status, setStatus] = useState<OrderStatus | 'ALL'>(
    initialStatus && ORDER_STATUSES.includes(initialStatus as OrderStatus)
      ? (initialStatus as OrderStatus)
      : 'ALL',
  )
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search, 180)
  const { storeId } = useStoreSettingsContext()
  const { data, loading, error, refresh } = useAsyncData(
    () => loadOrders(storeId),
    [storeId],
  )

  const counts = useMemo(() => {
    const map = new Map<OrderStatus, number>()
    for (const order of data || []) {
      map.set(order.status, (map.get(order.status) || 0) + 1)
    }
    return map
  }, [data])

  const filtered = useMemo(() => {
    const term = foldText(debouncedSearch)
    return (data || []).filter((order) => {
      if (status !== 'ALL' && order.status !== status) return false
      if (!term) return true
      return foldText(
        `${order.order_number} ${order.customer_name} ${order.customer_phone} ${order.wilaya_name} ${order.commune}`,
      ).includes(term)
    })
  }, [data, debouncedSearch, status])

  const changeStatus = (next: OrderStatus | 'ALL') => {
    setStatus(next)
    const params = new URLSearchParams(searchParams)
    if (next === 'ALL') {
      params.delete('status')
    } else {
      params.set('status', next)
    }
    setSearchParams(params, { replace: true })
  }

  return (
    <div>
      <PageHeader
        eyebrow="Orders"
        title="Orders"
        description="Every order placed through the storefront. Open an order to update its status or add private notes."
        actions={
          <Button
            variant="admin-secondary"
            shape="rounded"
            size="sm"
            onClick={refresh}
            loading={loading}
          >
            <RefreshIcon className="h-4 w-4" />
            Refresh
          </Button>
        }
      />

      {error && (
        <Alert tone="error" className="mt-5" title="Orders could not be loaded">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <Button variant="admin-secondary" size="sm" shape="rounded" onClick={refresh}>
              Try again
            </Button>
          </div>
        </Alert>
      )}

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-steel/80" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search order, name, phone, wilaya…"
            aria-label="Search orders"
            className="admin-field h-10 pl-10 pr-9"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-steel/80 hover:bg-frost/60 hover:text-navy"
              aria-label="Clear order search"
            >
              <XIcon className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
          <button
            type="button"
            onClick={() => changeStatus('ALL')}
            className={cn(
              'shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
              status === 'ALL'
                ? 'border-brand-surface bg-brand-surface text-brand-contrast'
                : 'border-edge bg-paper text-steel hover:border-brand/40',
            )}
          >
            All {data ? `(${data.length})` : ''}
          </button>
          {ORDER_STATUSES.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => changeStatus(value)}
              className={cn(
                'shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                status === value
                  ? 'border-brand-surface bg-brand-surface text-brand-contrast'
                  : 'border-edge bg-paper text-steel hover:border-brand/40',
              )}
            >
              {ORDER_STATUS_LABELS[value]} {data ? `(${counts.get(value) || 0})` : ''}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-steel">
        <p>
          {loading
            ? 'Loading orders…'
            : `${filtered.length} order${filtered.length === 1 ? '' : 's'} shown`}
        </p>
        {data && data.length >= PAGE_LIMIT && (
          <p>The most recent {PAGE_LIMIT} orders are loaded.</p>
        )}
      </div>

      <div className="mt-3 overflow-hidden admin-panel rounded-xl border border-edge bg-paper shadow-sm">
        <div className="hidden grid-cols-[1.2fr_1.3fr_1fr_0.7fr_0.8fr_2rem] gap-4 border-b border-edge bg-frost/30 px-4 py-2.5 text-[0.68rem] font-semibold uppercase tracking-[0.1em] text-steel lg:grid">
          <span>Order</span>
          <span>Customer</span>
          <span>Delivery</span>
          <span>Total</span>
          <span>Status</span>
          <span />
        </div>

        {loading && !data ? (
          <div className="divide-y divide-edge/60">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="flex items-center gap-4 p-4">
                <Skeleton className="h-10 w-full rounded-lg bg-frost/60" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<ClipboardListIcon className="h-5 w-5" />}
            title={data?.length ? 'No matching orders' : 'No orders yet'}
            description={
              data?.length
                ? 'Try another status filter or clear the search.'
                : 'Orders placed through the storefront will appear here.'
            }
            action={
              data?.length ? (
                <Button
                  variant="admin-secondary"
                  size="sm"
                  shape="rounded"
                  onClick={() => {
                    setSearch('')
                    changeStatus('ALL')
                  }}
                >
                  Clear filters
                </Button>
              ) : undefined
            }
            className="border-edge bg-frost/30 py-12"
          />
        ) : (
          <ul className="divide-y divide-edge/60">
            {filtered.map((order) => (
              <li key={order.id}>
                <Link
                  to={`/admin/orders/${order.id}`}
                  className="grid gap-2 px-4 py-4 transition-colors hover:bg-frost/40 lg:grid-cols-[1.2fr_1.3fr_1fr_0.7fr_0.8fr_2rem] lg:items-center lg:gap-4"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-semibold text-navy">
                      {order.order_number}
                    </p>
                    <p className="mt-0.5 text-[0.68rem] text-steel">
                      {formatDateTime(order.created_at)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-navy">
                      {order.customer_name}
                    </p>
                    <p className="truncate text-xs text-steel">
                      {order.customer_phone}
                    </p>
                  </div>
                  <div className="min-w-0 text-xs text-steel">
                    <p className="truncate">
                      {order.wilaya_name}, {order.commune}
                    </p>
                    <p className="mt-0.5 text-[0.68rem] text-steel">
                      {PAYMENT_METHOD_LABELS[order.payment_method]}
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-navy">
                    {formatDzd(order.total_dzd)}
                  </p>
                  <div>
                    <OrderStatusBadge status={order.status} />
                  </div>
                  <ChevronRightIcon className="hidden h-4 w-4 text-steel/60 lg:block" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
