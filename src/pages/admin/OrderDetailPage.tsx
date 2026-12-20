import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { OrderStatusBadge } from '../../components/ui/Badge'
import { Button, buttonStyles } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/Modal'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'
import { Skeleton } from '../../components/ui/Skeleton'
import {
  ArrowLeftIcon,
  CheckIcon,
  ClipboardListIcon,
  CopyIcon,
  CreditCardIcon,
  MailIcon,
  MapPinIcon,
  PhoneIcon,
  TruckIcon,
} from '../../components/ui/icons'
import { useStoreSettingsContext } from '../../context/StoreSettingsContext'
import { useToast } from '../../context/ToastContext'
import { useAsyncData } from '../../hooks/useAsyncData'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { copyText } from '../../lib/clipboard'
import { formatDateTime, formatDzd } from '../../lib/format'
import {
  DELIVERY_METHOD_LABELS,
  ORDER_STATUSES,
  ORDER_STATUS_HINTS,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
} from '../../lib/orders'
import { supabase } from '../../lib/supabase'
import type { Order, OrderItem, OrderStatus } from '../../types/domain'

interface OrderDetailData {
  order: Order
  items: OrderItem[]
}

async function loadOrderDetail(id: string | undefined, storeId: string | null): Promise<OrderDetailData | null> {
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null

  const [orderResult, itemsResult] = await Promise.all([
    supabase.from('orders').select('*').eq('id', id).eq('store_id', storeId ?? '').maybeSingle(),
    supabase
      .from('order_items')
      .select('*')
      .eq('store_id', storeId ?? '')
      .eq('order_id', id)
      .order('created_at', { ascending: true }),
  ])

  if (orderResult.error) throw new Error(orderResult.error.message)
  if (itemsResult.error) throw new Error(itemsResult.error.message)
  if (!orderResult.data) return null

  return {
    order: orderResult.data as Order,
    items: (itemsResult.data || []) as OrderItem[],
  }
}

export function OrderDetailPage() {
  const { orderId } = useParams<{ orderId: string }>()
  const { settings, storeId } = useStoreSettingsContext()
  const { showToast } = useToast()
  const { data, loading, error, refresh } = useAsyncData(
    () => loadOrderDetail(orderId, storeId),
    [orderId, storeId],
  )
  const [status, setStatus] = useState<OrderStatus>('NEW')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [confirmCancel, setConfirmCancel] = useState(false)

  useDocumentTitle(data ? `Order ${data.order.order_number}` : 'Order')

  useEffect(() => {
    if (!data) return
    setStatus(data.order.status)
    setNotes(data.order.internal_notes)
  }, [data])

  if (loading && !data) {
    return (
      <div>
        <Skeleton className="h-8 w-64 rounded-lg bg-frost" />
        <div className="mt-6 grid gap-5 xl:grid-cols-[1.7fr_1fr]">
          <div className="space-y-5">
            <Skeleton className="h-64 rounded-xl bg-frost" />
            <Skeleton className="h-52 rounded-xl bg-frost" />
          </div>
          <Skeleton className="h-96 rounded-xl bg-frost" />
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div>
        <Alert tone="error" title="Order could not be loaded">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <Button variant="admin-secondary" size="sm" shape="rounded" onClick={refresh}>
              Try again
            </Button>
          </div>
        </Alert>
      </div>
    )
  }

  if (!data) {
    return (
      <EmptyState
        icon={<ClipboardListIcon className="h-5 w-5" />}
        title="Order not found"
        description="This order may have been removed, or the link is incorrect."
        action={
          <Link to="/admin/orders" className={buttonStyles({ variant: 'admin', shape: 'rounded' })}>
            Back to orders
          </Link>
        }
        className="border-edge bg-paper py-16"
      />
    )
  }

  const { order, items } = data
  const cancelled = order.status === 'CANCELLED'
  const dirty = status !== order.status || notes !== order.internal_notes
  const manualPaymentUrl =
    order.payment_method === 'MANUAL' && settings?.payment_page_enabled
      ? `/pay/${settings.payment_slug}`
      : null
  const statusChanged = status !== order.status

  const commitSave = async () => {
    setSaving(true)
    setSaveError(null)
    const { error: updateError } = await supabase
      .from('orders')
      .update({ status, internal_notes: notes })
      .eq('id', order.id)

    setSaving(false)

    if (updateError) {
      const message = updateError.message.includes('cancelled order cannot be reopened')
        ? 'A cancelled order cannot be reopened.'
        : updateError.message
      setSaveError(message)
      showToast(message, 'error')
      return
    }

    setConfirmCancel(false)
    showToast('Order updated.')
    refresh()
  }

  const handleSave = () => {
    if (status === 'CANCELLED' && order.status !== 'CANCELLED') {
      setConfirmCancel(true)
      return
    }
    void commitSave()
  }

  const copy = async (value: string, label: string) => {
    const copied = await copyText(value)
    showToast(
      copied ? `${label} copied.` : `Could not copy the ${label.toLowerCase()}.`,
      copied ? 'success' : 'error',
    )
  }

  return (
    <div>
      <Link
        to="/admin/orders"
        className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-steel hover:text-navy"
      >
        <ArrowLeftIcon className="h-3.5 w-3.5" />
        Back to orders
      </Link>

      <PageHeader
        eyebrow="Order detail"
        title={order.order_number}
        description={`Placed ${formatDateTime(order.created_at)} by ${order.customer_name}.`}
        actions={
          <>
            <OrderStatusBadge status={order.status} />
            <span className="inline-flex items-center rounded-full border border-edge bg-paper px-2.5 py-0.5 text-[0.7rem] font-semibold text-steel">
              {PAYMENT_METHOD_LABELS[order.payment_method]}
            </span>
          </>
        }
      />

      <div className="mt-6 grid gap-5 xl:grid-cols-[1.7fr_1fr]">
        <div className="space-y-5">
          <section className="admin-panel rounded-xl border border-edge bg-paper shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-edge px-5 py-4">
              <h2 className="font-display text-lg font-semibold text-navy">
                Items
              </h2>
              <span className="text-xs text-steel">
                {items.reduce((sum, item) => sum + item.quantity, 0)} unit
                {items.reduce((sum, item) => sum + item.quantity, 0) === 1 ? '' : 's'}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] text-left text-sm">
                <thead>
                  <tr className="border-b border-edge/60 text-[0.66rem] uppercase tracking-[0.1em] text-steel">
                    <th className="px-5 py-2.5 font-semibold">Product</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Price</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Qty</th>
                    <th className="px-5 py-2.5 text-right font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-edge/60">
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-navy">{item.product_name}</p>
                        {item.offer_quantity && item.offer_total_dzd ? (
                          <p className="mt-0.5 text-[0.68rem] font-semibold text-brand">Offer: {item.offer_quantity} for {formatDzd(item.offer_total_dzd)}</p>
                        ) : null}
                        {!item.product_id && (
                          <p className="mt-0.5 text-[0.68rem] text-steel/80">
                            Product has since been deleted
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3.5 text-right text-steel">
                        {formatDzd(item.unit_price_dzd)}
                      </td>
                      <td className="px-3 py-3.5 text-right text-steel">
                        {item.quantity}
                      </td>
                      <td className="px-5 py-3.5 text-right font-semibold text-navy">
                        {formatDzd(item.line_total_dzd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <dl className="space-y-2 border-t border-edge/60 px-5 py-4 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-steel">Subtotal</dt>
                <dd className="text-navy">{formatDzd(order.subtotal_dzd)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-steel">Delivery</dt>
                <dd className="text-navy">{formatDzd(order.shipping_fee_dzd)}</dd>
              </div>
              <div className="flex justify-between gap-3 border-t border-edge pt-2">
                <dt className="font-semibold text-navy">Total</dt>
                <dd className="font-semibold text-navy">{formatDzd(order.total_dzd)}</dd>
              </div>
            </dl>
          </section>

          <section className="admin-panel rounded-xl border border-edge bg-paper shadow-sm">
            <div className="border-b border-edge px-5 py-4">
              <h2 className="font-display text-lg font-semibold text-navy">
                Customer and delivery
              </h2>
            </div>
            <div className="grid gap-6 p-5 sm:grid-cols-2">
              <div>
                <p className="text-[0.66rem] font-semibold uppercase tracking-[0.1em] text-steel">
                  Customer
                </p>
                <p className="mt-2 text-sm font-semibold text-navy">
                  {order.customer_name}
                </p>
                <div className="mt-2 space-y-2 text-sm">
                  <div className="flex items-center gap-2">
                    <PhoneIcon className="h-4 w-4 shrink-0 text-steel/80" />
                    <a
                      href={`tel:${order.customer_phone}`}
                      className="font-medium text-navy hover:text-brand"
                    >
                      {order.customer_phone}
                    </a>
                    <button
                      type="button"
                      onClick={() => void copy(order.customer_phone, 'Phone number')}
                      className="rounded p-1 text-steel/80 hover:bg-frost/60 hover:text-navy"
                      aria-label="Copy phone number"
                    >
                      <CopyIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {order.customer_email ? (
                    <a
                      href={`mailto:${order.customer_email}`}
                      className="flex items-center gap-2 break-all text-steel hover:text-brand"
                    >
                      <MailIcon className="h-4 w-4 shrink-0 text-steel/80" />
                      {order.customer_email}
                    </a>
                  ) : (
                    <p className="flex items-center gap-2 text-xs text-steel/80">
                      <MailIcon className="h-4 w-4" />
                      No email provided
                    </p>
                  )}
                </div>
              </div>

              <div>
                <p className="text-[0.66rem] font-semibold uppercase tracking-[0.1em] text-steel">
                  Delivery
                </p>
                <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-navy">
                  <TruckIcon className="h-4 w-4 text-steel/80" />
                  {DELIVERY_METHOD_LABELS[order.delivery_method]}
                </p>
                <p className="mt-2 flex items-start gap-2 text-sm leading-6 text-steel">
                  <MapPinIcon className="mt-1 h-4 w-4 shrink-0 text-steel/80" />
                  <span>
                    {order.commune}, {order.wilaya_name} ({String(order.wilaya_code).padStart(2, '0')})
                    <br />
                    {order.delivery_address}
                  </span>
                </p>
                {order.pickup_point_info && (
                  <p className="mt-2 whitespace-pre-line rounded-lg bg-frost/30 px-3 py-2 text-xs leading-5 text-steel">
                    {order.pickup_point_info}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() =>
                    void copy(
                      `${order.delivery_address}, ${order.commune}, ${order.wilaya_name}`,
                      'Delivery address',
                    )
                  }
                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-steel hover:text-brand"
                >
                  <CopyIcon className="h-3.5 w-3.5" />
                  Copy address
                </button>
              </div>

              {order.notes && (
                <div className="sm:col-span-2">
                  <p className="text-[0.66rem] font-semibold uppercase tracking-[0.1em] text-steel">
                    Customer notes
                  </p>
                  <p className="mt-2 whitespace-pre-line rounded-lg border border-warning/30 bg-warning-soft px-3 py-2.5 text-sm leading-6 text-navy">
                    {order.notes}
                  </p>
                </div>
              )}
            </div>
          </section>
        </div>

        <div className="space-y-5">
          <section className="admin-panel rounded-xl border border-edge bg-paper shadow-sm">
            <div className="border-b border-edge px-5 py-4">
              <h2 className="font-display text-lg font-semibold text-navy">
                Status and notes
              </h2>
              <p className="text-xs text-steel">
                Private notes are never shown to the customer.
              </p>
            </div>
            <div className="space-y-4 p-5">
              {cancelled && (
                <Alert tone="warning" title="This order is cancelled">
                  Cancellation is final and its stock has been restored. Only notes
                  can be edited.
                </Alert>
              )}

              <div>
                <label
                  htmlFor="order-status"
                  className="mb-1.5 block text-[0.8rem] font-semibold text-navy"
                >
                  Order status
                </label>
                <select
                  id="order-status"
                  value={status}
                  onChange={(event) => setStatus(event.target.value as OrderStatus)}
                  disabled={cancelled || saving}
                  className="admin-field"
                >
                  {ORDER_STATUSES.map((value) => (
                    <option key={value} value={value}>
                      {ORDER_STATUS_LABELS[value]}
                    </option>
                  ))}
                </select>
                {statusChanged && !cancelled && (
                  <p className="mt-1.5 text-xs leading-5 text-steel">
                    {ORDER_STATUS_HINTS[status] || ''}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="internal-notes"
                  className="mb-1.5 block text-[0.8rem] font-semibold text-navy"
                >
                  Internal notes
                </label>
                <textarea
                  id="internal-notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  rows={5}
                  maxLength={5000}
                  disabled={saving}
                  placeholder="Packaging, confirmation call, delivery follow-up…"
                  className="admin-field resize-y"
                />
                <p className="mt-1 text-right text-[0.68rem] text-steel/80">
                  {notes.length}/5000
                </p>
              </div>

              {saveError && <Alert tone="error">{saveError}</Alert>}

              <Button
                variant="admin"
                shape="rounded"
                fullWidth
                loading={saving}
                disabled={!dirty}
                onClick={handleSave}
              >
                <CheckIcon className="h-4 w-4" />
                {saving ? 'Saving…' : 'Save changes'}
              </Button>
              {cancelled && !dirty && (
                <p className="text-center text-[0.68rem] text-steel/80">
                  Notes can still be updated.
                </p>
              )}
            </div>
          </section>

          <section className="admin-panel rounded-xl border border-edge bg-paper shadow-sm">
            <div className="border-b border-edge px-5 py-4">
              <h2 className="font-display text-lg font-semibold text-navy">
                Payment
              </h2>
            </div>
            <div className="space-y-3 p-5 text-sm">
              <div className="flex items-start gap-2">
                <CreditCardIcon className="mt-0.5 h-4 w-4 text-steel/80" />
                <div>
                  <p className="font-medium text-navy">
                    {PAYMENT_METHOD_LABELS[order.payment_method]}
                  </p>
                  <p className="mt-0.5 text-xs leading-5 text-steel">
                    {order.payment_method === 'COD'
                      ? 'Collect the total when the order is delivered.'
                      : 'Confirm the transfer before dispatch.'}
                  </p>
                </div>
              </div>
              <div className="rounded-lg bg-frost/30 px-3 py-2.5">
                <div className="flex justify-between gap-2 text-xs">
                  <span className="text-steel">Order total</span>
                  <span className="font-semibold text-navy">
                    {formatDzd(order.total_dzd)}
                  </span>
                </div>
              </div>
              {manualPaymentUrl && order.payment_method === 'MANUAL' && (
                <Link
                  to={manualPaymentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"
                >
                  Open public payment page
                </Link>
              )}
            </div>
          </section>

          <section className="admin-panel rounded-xl border border-edge bg-paper px-5 py-4 text-xs text-steel shadow-sm">
            <div className="flex justify-between gap-3 py-1">
              <span>Created</span>
              <span className="text-navy">{formatDateTime(order.created_at)}</span>
            </div>
            <div className="flex justify-between gap-3 py-1">
              <span>Last updated</span>
              <span className="text-navy">{formatDateTime(order.updated_at)}</span>
            </div>
            <div className="flex justify-between gap-3 py-1">
              <span>Stock restored</span>
              <span className="text-navy">{order.stock_restored ? 'Yes' : 'No'}</span>
            </div>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={confirmCancel}
        onClose={() => {
          setConfirmCancel(false)
          setStatus(order.status)
        }}
        onConfirm={() => void commitSave()}
        title="Cancel this order?"
        description="Cancelling is final. The reserved quantities will be added back to stock, and the order cannot be reopened."
        confirmLabel="Cancel order"
        cancelLabel="Keep order"
        tone="danger"
        loading={saving}
      />
    </div>
  )
}
