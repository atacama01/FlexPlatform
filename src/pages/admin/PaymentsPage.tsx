import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog, Modal } from '../../components/ui/Modal'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input, Textarea } from '../../components/ui/Fields'
import { PageHeader } from '../../components/ui/PageHeader'
import { Skeleton } from '../../components/ui/Skeleton'
import {
  AlertTriangleIcon,
  CopyIcon,
  CreditCardIcon,
  DownloadIcon,
  ExternalLinkIcon,
  PencilIcon,
  PlusIcon,
  QrCodeIcon,
  RefreshIcon,
  TrashIcon,
} from '../../components/ui/icons'
import {
  useStoreSettingsContext,
} from '../../context/StoreSettingsContext'
import { useToast } from '../../context/ToastContext'
import { useAsyncData } from '../../hooks/useAsyncData'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { copyText } from '../../lib/clipboard'
import { databaseErrorMessage, errorMessage } from '../../lib/errors'
import { downloadQrPng, generateQrDataUrl } from '../../lib/qr'
import { supabase } from '../../lib/supabase'
import { cn } from '../../lib/utils'
import type { PaymentMethodRecord } from '../../types/domain'

interface MethodFormState {
  label: string
  holderName: string
  bankName: string
  accountNumber: string
  instructions: string
  isEnabled: boolean
}

const emptyMethodForm: MethodFormState = {
  label: '',
  holderName: '',
  bankName: '',
  accountNumber: '',
  instructions: '',
  isEnabled: true,
}

async function loadPaymentMethods(storeId: string | null): Promise<PaymentMethodRecord[]> {
  const { data, error } = await supabase
    .from('payment_methods')
    .select('*')
    .eq('store_id', storeId ?? '')
    .order('created_at', { ascending: true })

  if (error) throw new Error(error.message)
  return (data || []) as PaymentMethodRecord[]
}

export function PaymentsPage() {
  useDocumentTitle('Payments')
  const {
    settings,
    storeId,
    storeSlug,
    loading: settingsLoading,
    error: settingsError,
    refresh: refreshSettings,
  } = useStoreSettingsContext()
  const { showToast } = useToast()
  const { data: methods, loading, error, refresh } = useAsyncData(
    () => loadPaymentMethods(storeId),
    [storeId],
  )
  const [pageSaving, setPageSaving] = useState(false)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<PaymentMethodRecord | null>(null)
  const [form, setForm] = useState<MethodFormState>(emptyMethodForm)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<PaymentMethodRecord | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [confirmRegenerate, setConfirmRegenerate] = useState(false)
  const [regenerating, setRegenerating] = useState(false)
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [qrLoading, setQrLoading] = useState(false)
  const [qrError, setQrError] = useState<string | null>(null)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  const publicUrl = useMemo(
    () =>
      settings
        ? `${window.location.origin}${storeSlug === 'flex-store' ? '' : `/s/${storeSlug}`}/pay/${settings.payment_slug}`
        : '',
    [settings, storeSlug],
  )

  useEffect(() => {
    if (!publicUrl) {
      setQrDataUrl('')
      return
    }
    let active = true
    setQrLoading(true)
    setQrError(null)
    generateQrDataUrl(publicUrl)
      .then((url) => {
        if (active) setQrDataUrl(url)
      })
      .catch((failure: unknown) => {
        if (active) setQrError(errorMessage(failure))
      })
      .finally(() => {
        if (active) setQrLoading(false)
      })
    return () => {
      active = false
    }
  }, [publicUrl])

  const enabledCount = (methods || []).filter((method) => method.is_enabled).length
  const manualAvailable = Boolean(
    settings?.payment_page_enabled && enabledCount > 0,
  )

  const openCreate = () => {
    setEditing(null)
    setForm(emptyMethodForm)
    setFormError(null)
    setEditorOpen(true)
  }

  const openEdit = (method: PaymentMethodRecord) => {
    setEditing(method)
    setForm({
      label: method.label,
      holderName: method.holder_name,
      bankName: method.bank_name || '',
      accountNumber: method.account_number,
      instructions: method.instructions || '',
      isEnabled: method.is_enabled,
    })
    setFormError(null)
    setEditorOpen(true)
  }

  const setField = <K extends keyof MethodFormState>(
    key: K,
    value: MethodFormState[K],
  ) => {
    setForm((current) => ({ ...current, [key]: value }))
    setFormError(null)
  }

  const togglePage = async () => {
    if (!settings) return
    setPageSaving(true)
    const next = !settings.payment_page_enabled
    const { error: updateError } = await supabase
      .from('store_settings')
      .update({ payment_page_enabled: next })
      .eq('store_id', storeId ?? '')
    setPageSaving(false)

    if (updateError) {
      showToast(databaseErrorMessage(updateError.message), 'error')
      return
    }

    showToast(
      next
        ? 'Public payment page enabled.'
        : 'Public payment page disabled. Manual payment is hidden at checkout.',
      'info',
    )
    refreshSettings()
  }

  const toggleMethod = async (method: PaymentMethodRecord) => {
    setBusyId(method.id)
    const { error: updateError } = await supabase
      .from('payment_methods')
      .update({ is_enabled: !method.is_enabled })
      .eq('id', method.id)
    setBusyId(null)

    if (updateError) {
      showToast(databaseErrorMessage(updateError.message), 'error')
      return
    }

    showToast(
      method.is_enabled
        ? `${method.label} hidden from the payment page.`
        : `${method.label} published on the payment page.`,
      'info',
    )
    refresh()
  }

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)

    const label = form.label.trim()
    const holderName = form.holderName.trim()
    const bankName = form.bankName.trim()
    const accountNumber = form.accountNumber.trim()
    const instructions = form.instructions.trim()

    if (label.length < 1 || label.length > 80) {
      setFormError('Enter a label between 1 and 80 characters.')
      return
    }
    if (holderName.length < 1 || holderName.length > 160) {
      setFormError('Enter the account holder name (160 characters or fewer).')
      return
    }
    if (bankName.length > 160) {
      setFormError('Bank name must be 160 characters or fewer.')
      return
    }
    if (accountNumber.length < 1 || accountNumber.length > 120) {
      setFormError('Enter an account number (120 characters or fewer).')
      return
    }
    if (instructions.length > 1000) {
      setFormError('Instructions must be 1000 characters or fewer.')
      return
    }

    setSaving(true)
    const payload = {
      store_id: storeId ?? '',
      label,
      holder_name: holderName,
      bank_name: bankName || null,
      account_number: accountNumber,
      instructions: instructions || null,
      is_enabled: form.isEnabled,
    }

    const result = editing
      ? await supabase
          .from('payment_methods')
          .update(payload)
          .eq('id', editing.id)
          .select('id')
          .single()
      : await supabase.from('payment_methods').insert(payload).select('id').single()

    setSaving(false)

    if (result.error) {
      setFormError(databaseErrorMessage(result.error.message))
      return
    }

    setEditorOpen(false)
    showToast(editing ? 'Payment method updated.' : 'Payment method added.')
    refresh()
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    const { error: deleteError } = await supabase
      .from('payment_methods')
      .delete()
      .eq('id', deleteTarget.id)
    setDeleting(false)

    if (deleteError) {
      showToast(databaseErrorMessage(deleteError.message), 'error')
      return
    }

    const label = deleteTarget.label
    setDeleteTarget(null)
    showToast(`${label} deleted.`, 'info')
    refresh()
  }

  const handleRegenerate = async () => {
    setRegenerating(true)
    const { error: rpcError } = await supabase.rpc('regenerate_payment_slug', { p_store_id: storeId ?? '' })
    setRegenerating(false)

    if (rpcError) {
      showToast(errorMessage(rpcError), 'error')
      return
    }

    setConfirmRegenerate(false)
    showToast('A new payment link and QR code were generated.', 'info')
    refreshSettings()
  }

  const copyLink = async () => {
    if (!publicUrl) return
    const copied = await copyText(publicUrl)
    showToast(
      copied ? 'Payment link copied.' : 'Could not copy the payment link.',
      copied ? 'success' : 'error',
    )
  }

  const downloadQr = async () => {
    if (!publicUrl || !settings) return
    setDownloadError(null)
    try {
      await downloadQrPng(publicUrl, `payment-qr-${settings.payment_slug}.png`)
      showToast('QR code downloaded.')
    } catch (failure) {
      setDownloadError(errorMessage(failure))
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Payments"
        title="Payment details"
        description="Publish bank or CCP details for manual transfers, and share them with a link or QR code."
        actions={
          <Button variant="admin" shape="rounded" size="sm" onClick={openCreate}>
            <PlusIcon className="h-4 w-4" />
            Add method
          </Button>
        }
      />

      {settingsError && (
        <Alert tone="error" className="mt-5" title="Store settings could not be loaded">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{settingsError}</span>
            <Button
              variant="admin-secondary"
              size="sm"
              shape="rounded"
              onClick={refreshSettings}
            >
              Try again
            </Button>
          </div>
        </Alert>
      )}

      {error && (
        <Alert tone="error" className="mt-5" title="Payment methods could not be loaded">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <Button variant="admin-secondary" size="sm" shape="rounded" onClick={refresh}>
              Try again
            </Button>
          </div>
        </Alert>
      )}

      <section className="mt-5 overflow-hidden admin-panel rounded-xl border border-edge bg-paper shadow-sm">
        <div className="flex flex-col gap-4 border-b border-edge px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-navy">
              Public payment page
            </h2>
            <p className="mt-0.5 text-xs leading-5 text-steel">
              One link lists every enabled method. Customers never see disabled
              records.
            </p>
          </div>
          {settingsLoading || !settings ? (
            <Skeleton className="h-8 w-28 rounded-full bg-frost" />
          ) : (
            <button
              type="button"
              role="switch"
              aria-checked={settings.payment_page_enabled}
              aria-label="Enable public payment page"
              disabled={pageSaving}
              onClick={() => void togglePage()}
              className={cn(
                'inline-flex h-8 w-14 shrink-0 items-center rounded-full border px-1 transition-colors disabled:opacity-50',
                settings.payment_page_enabled
                  ? 'border-brand-surface bg-brand-surface'
                  : 'border-edge bg-frost',
              )}
            >
              <span
                className={cn(
                  'h-6 w-6 rounded-full bg-paper shadow transition-transform',
                  settings.payment_page_enabled ? 'translate-x-6' : 'translate-x-0',
                )}
              />
            </button>
          )}
        </div>

        {!settings ? (
          <div className="grid gap-5 p-5 sm:grid-cols-[1.4fr_1fr]">
            <Skeleton className="h-40 rounded-xl bg-frost/60" />
            <Skeleton className="h-48 rounded-xl bg-frost/60" />
          </div>
        ) : (
          <div className="grid gap-6 p-5 lg:grid-cols-[1.4fr_1fr]">
            <div className="min-w-0">
              {!settings.payment_page_enabled && (
                <Alert
                  tone="warning"
                  title="The payment page is disabled"
                  className="mb-4"
                >
                  The link below does not work for customers, and manual payment is
                  hidden at checkout.
                </Alert>
              )}

              {settings.payment_page_enabled && enabledCount === 0 && (
                <Alert
                  tone="warning"
                  title="No payment methods are enabled"
                  className="mb-4"
                >
                  The page is public, but manual payment stays hidden at checkout
                  until at least one method below is enabled.
                </Alert>
              )}

              <label
                htmlFor="payment-public-url"
                className="mb-1.5 block text-[0.8rem] font-semibold text-navy"
              >
                Payment link
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="payment-public-url"
                  readOnly
                  value={publicUrl}
                  onFocus={(event) => event.target.select()}
                  className="admin-field flex-1 font-mono text-xs"
                />
                <Button
                  variant="admin-secondary"
                  shape="rounded"
                  size="sm"
                  onClick={() => void copyLink()}
                >
                  <CopyIcon className="h-4 w-4" />
                  Copy
                </Button>
                <Link
                  to={`${storeSlug === 'flex-store' ? '' : `/s/${storeSlug}`}/pay/${settings.payment_slug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-edge bg-paper px-3.5 text-[0.8rem] font-semibold text-navy shadow-sm hover:bg-frost/40"
                >
                  <ExternalLinkIcon className="h-4 w-4" />
                  Open
                </Link>
              </div>
              <p className="mt-2 text-[0.68rem] leading-5 text-steel">
                The link is unguessable and safe to share. Regenerating it below
                breaks every previously shared copy.
              </p>

              <div className="mt-5 rounded-lg border border-edge bg-frost/30 p-3.5">
                <div className="flex items-start gap-2.5">
                  <QrCodeIcon className="mt-0.5 h-4 w-4 shrink-0 text-steel" />
                  <div>
                    <p className="text-xs font-semibold text-navy">
                      Manual payment at checkout
                    </p>
                    <p className="mt-0.5 text-[0.68rem] leading-5 text-steel">
                      {manualAvailable
                        ? `Available — ${enabledCount} method${enabledCount === 1 ? '' : 's'} published.`
                        : 'Unavailable until the page is enabled and at least one method is published.'}
                    </p>
                  </div>
                  {manualAvailable && <Badge tone="success">Live</Badge>}
                </div>
              </div>

              <div className="mt-5 flex flex-col gap-2 border-t border-edge/60 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-semibold text-navy">Payment link</p>
                  <p className="text-[0.68rem] text-steel">
                    Regenerate if the link was shared by mistake.
                  </p>
                </div>
                <Button
                  variant="admin-danger"
                  shape="rounded"
                  size="sm"
                  onClick={() => setConfirmRegenerate(true)}
                >
                  <RefreshIcon className="h-4 w-4" />
                  Regenerate link
                </Button>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center rounded-xl border border-edge bg-frost/30 p-5">
              {qrError ? (
                <div className="text-center">
                  <AlertTriangleIcon className="mx-auto h-6 w-6 text-danger" />
                  <p className="mt-2 text-sm font-semibold text-navy">
                    QR code could not be generated
                  </p>
                  <p className="mt-1 text-xs text-steel">{qrError}</p>
                </div>
              ) : qrLoading || !qrDataUrl ? (
                <Skeleton className="h-44 w-44 rounded-lg bg-frost" />
              ) : (
                <img
                  src={qrDataUrl}
                  alt={`QR code for the ${settings.store_name} payment page`}
                  className="h-44 w-44 rounded-lg border border-edge bg-paper p-1.5"
                />
              )}

              <p className="mt-3 text-center text-xs font-semibold text-navy">
                Scan to open payment details
              </p>
              <p className="mt-0.5 text-center text-[0.65rem] leading-4 text-steel">
                PNG, generated in your browser
              </p>
              <Button
                variant="admin-secondary"
                shape="rounded"
                size="sm"
                className="mt-3"
                disabled={!qrDataUrl || qrLoading}
                onClick={() => void downloadQr()}
              >
                <DownloadIcon className="h-4 w-4" />
                Download PNG
              </Button>
              {downloadError && (
                <p className="mt-2 text-center text-[0.68rem] text-danger">
                  {downloadError}
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      <section className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold text-navy">
              Payment methods
            </h2>
            <p className="mt-0.5 text-xs text-steel">
              {methods
                ? `${enabledCount} of ${methods.length} method${methods.length === 1 ? '' : 's'} published`
                : 'Loading methods…'}
            </p>
          </div>
          <Button variant="admin-secondary" shape="rounded" size="sm" onClick={openCreate}>
            <PlusIcon className="h-4 w-4" />
            Add method
          </Button>
        </div>

        <div className="mt-4">
          {loading && !methods ? (
            <div className="space-y-3">
              {Array.from({ length: 2 }).map((_, index) => (
                <Skeleton key={index} className="h-36 rounded-xl bg-frost" />
              ))}
            </div>
          ) : (methods?.length || 0) === 0 ? (
            <EmptyState
              icon={<CreditCardIcon className="h-5 w-5" />}
              title="No payment methods yet"
              description="Add a bank account or CCP record to publish manual payment details."
              action={
                <Button variant="admin" shape="rounded" size="sm" onClick={openCreate}>
                  <PlusIcon className="h-4 w-4" />
                  Add payment method
                </Button>
              }
              className="border-edge bg-paper py-12"
            />
          ) : (
            <ul className="space-y-3">
              {methods?.map((method) => (
                <li
                  key={method.id}
                  className="admin-panel rounded-xl border border-edge bg-paper p-4 shadow-sm sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-lg font-semibold text-navy">
                          {method.label}
                        </h3>
                        <Badge tone={method.is_enabled ? 'success' : 'neutral'}>
                          {method.is_enabled ? 'Published' : 'Hidden'}
                        </Badge>
                      </div>
                      <dl className="mt-2 grid gap-x-6 gap-y-1.5 text-sm text-steel sm:grid-cols-2">
                        <div>
                          <dt className="text-[0.65rem] font-semibold uppercase tracking-wide text-steel/80">
                            Account holder
                          </dt>
                          <dd className="mt-0.5">{method.holder_name}</dd>
                        </div>
                        <div>
                          <dt className="text-[0.65rem] font-semibold uppercase tracking-wide text-steel/80">
                            {method.bank_name ? 'Bank / account' : 'Account number'}
                          </dt>
                          <dd className="mt-0.5 font-mono text-xs">
                            {method.bank_name ? `${method.bank_name} · ` : ''}
                            {method.account_number}
                          </dd>
                        </div>
                      </dl>
                      {method.instructions && (
                        <p className="mt-2 max-w-2xl whitespace-pre-line text-xs leading-5 text-steel">
                          {method.instructions}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void toggleMethod(method)}
                        disabled={busyId === method.id}
                        className="rounded-lg border border-edge bg-paper px-2.5 py-1.5 text-xs font-semibold text-steel hover:bg-frost/40 disabled:opacity-50"
                      >
                        {busyId === method.id
                          ? 'Saving…'
                          : method.is_enabled
                            ? 'Hide'
                            : 'Publish'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(method)}
                        className="rounded-lg border border-edge bg-paper p-2 text-steel hover:bg-frost/40 hover:text-navy"
                        aria-label={`Edit ${method.label}`}
                      >
                        <PencilIcon className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(method)}
                        className="rounded-lg border border-danger/30 bg-paper p-2 text-danger hover:bg-danger-soft"
                        aria-label={`Delete ${method.label}`}
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <Modal
        open={editorOpen}
        onClose={() => {
          if (!saving) setEditorOpen(false)
        }}
        title={editing ? 'Edit payment method' : 'Add payment method'}
        description="Only fields you fill are shown publicly. The account number is displayed exactly as entered."
        size="md"
        closeDisabled={saving}
      >
        <form onSubmit={handleSave} noValidate className="space-y-4">
          <Input
            variant="admin"
            label="Label"
            required
            maxLength={80}
            value={form.label}
            onChange={(event) => setField('label', event.target.value)}
            placeholder="CCP — Algérie Poste"
          />
          <Input
            variant="admin"
            label="Account holder"
            required
            maxLength={160}
            value={form.holderName}
            onChange={(event) => setField('holderName', event.target.value)}
            placeholder="Full name as it appears on the account"
          />
          <Input
            variant="admin"
            label="Bank name (optional)"
            maxLength={160}
            value={form.bankName}
            onChange={(event) => setField('bankName', event.target.value)}
            placeholder="Algérie Poste, BNA, CPA…"
          />
          <Input
            variant="admin"
            label="Account number"
            required
            maxLength={120}
            value={form.accountNumber}
            onChange={(event) => setField('accountNumber', event.target.value)}
            placeholder="CCP number or bank account"
            hint="Displayed publicly with a copy button."
          />
          <Textarea
            variant="admin"
            label="Instructions (optional)"
            maxLength={1000}
            rows={4}
            value={form.instructions}
            onChange={(event) => setField('instructions', event.target.value)}
            placeholder="Include the order number in the transfer reference, then send the receipt by WhatsApp."
          />
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-edge p-3 hover:bg-frost/40">
            <input
              type="checkbox"
              checked={form.isEnabled}
              onChange={(event) => setField('isEnabled', event.target.checked)}
              className="mt-0.5 h-4 w-4 accent-brand"
            />
            <span>
              <span className="block text-sm font-semibold text-navy">
                Publish this method
              </span>
              <span className="mt-0.5 block text-xs leading-5 text-steel">
                Hidden methods stay saved but are never shown to customers.
              </span>
            </span>
          </label>

          {formError && <Alert tone="error">{formError}</Alert>}

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="admin-secondary"
              shape="rounded"
              onClick={() => setEditorOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" variant="admin" shape="rounded" loading={saving}>
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Add method'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        title={`Delete ${deleteTarget?.label || 'payment method'}?`}
        description="Customers will no longer see these account details. This cannot be undone."
        confirmLabel="Delete method"
        cancelLabel="Keep method"
        tone="danger"
        loading={deleting}
      />

      <ConfirmDialog
        open={confirmRegenerate}
        onClose={() => {
          if (!regenerating) setConfirmRegenerate(false)
        }}
        onConfirm={() => void handleRegenerate()}
        title="Regenerate the payment link?"
        description="A new unguessable link and QR code will be created. Every previously shared link and printed QR code will stop working immediately."
        confirmLabel="Regenerate link"
        cancelLabel="Keep current link"
        tone="danger"
        loading={regenerating}
      />
    </div>
  )
}
