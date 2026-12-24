import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert } from '../../../components/ui/Alert'
import { Badge, type BadgeTone } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/Fields'
import { ConfirmDialog } from '../../../components/ui/Modal'
import {
  CheckCircleIcon,
  ExternalLinkIcon,
  LockIcon,
  RefreshIcon,
  TrashIcon,
} from '../../../components/ui/icons'
import { customDomainManagementEnabled } from '../../../config/deployment'
import { useStoreSettingsContext } from '../../../context/StoreSettingsContext'
import { useToast } from '../../../context/ToastContext'
import { validateSellerDomain } from '../../../lib/customDomain'
import {
  addCustomDomain,
  DomainApiError,
  fetchCustomDomain,
  removeCustomDomain,
  retryDomainCleanup,
} from '../../../lib/domains'
import { errorMessage } from '../../../lib/errors'
import { getPlan } from '../../../lib/plans'
import type { CustomDomain, CustomDomainState } from '../../../types/domain'
import {
  useStoreLanguage,
  type TranslationKey,
} from '../../../context/StoreLanguageContext'

const STATUS_TONES: Record<CustomDomainState, BadgeTone> = {
  pending_dns: 'warning',
  active: 'success',
  error: 'danger',
  cleanup_failed: 'danger',
}

const STATUS_LABEL_KEYS: Record<CustomDomainState, TranslationKey> = {
  pending_dns: 'adminStatusPendingDns',
  active: 'adminStatusActive',
  error: 'adminStatusSetupError',
  cleanup_failed: 'adminStatusCleanupNeeded',
}

function platformHostname(): string {
  const configured = import.meta.env.VITE_SITE_URL
  if (configured) {
    try {
      return new URL(configured).hostname
    } catch {
      // Fall through to the current hostname.
    }
  }
  return window.location.hostname
}

export function DomainTab() {
  const { t } = useStoreLanguage()
  const { store } = useStoreSettingsContext()
  const { showToast } = useToast()
  const plan = getPlan(store?.plan ?? 'free')
  const [domain, setDomain] = useState<CustomDomain | null>(null)
  const [hostname, setHostname] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)

  const managementEnabled = customDomainManagementEnabled()

  const load = useCallback(async () => {
    if (!managementEnabled) return
    setLoading(true)
    setError(null)
    try {
      setDomain(await fetchCustomDomain())
    } catch (loadError) {
      setError(errorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }, [managementEnabled])

  useEffect(() => {
    if (managementEnabled) void load()
  }, [load, managementEnabled])

  async function run(action: () => Promise<CustomDomain | null>, success: string) {
    setBusy(true)
    setError(null)
    try {
      setDomain(await action())
      showToast(success, 'success')
    } catch (actionError) {
      const message = errorMessage(actionError)
      setError(message)
      if (actionError instanceof DomainApiError && actionError.code === 'DOMAIN_TAKEN') {
        setFieldError(message)
      }
    } finally {
      setBusy(false)
    }
  }

  function handleAdd() {
    const value = validateSellerDomain(hostname)
    if (!value) {
      setFieldError(t('adminDomainInvalid'))
      return
    }
    setFieldError(null)
    void run(
      () => addCustomDomain(value),
      t('adminDomainAdded'),
    )
  }

  function handleRemove() {
    setConfirmRemove(false)
    void run(removeCustomDomain, t('adminDomainRemoved'))
  }

  function handleRetry() {
    void run(retryDomainCleanup, t('adminCleanupDone'))
  }

  if (!managementEnabled) {
    return (
      <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <LockIcon className="mt-0.5 h-5 w-5 shrink-0 text-steel" />
          <div>
            <h2 className="font-display text-lg font-semibold text-navy">
              {t('adminDomainCustom')}
            </h2>
            <p className="mt-1 text-sm font-medium text-navy">
              {t('adminDomainManagedElsewhere')}
            </p>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-steel">
              {t('adminDomainManagedElsewhereHint')}
            </p>
          </div>
        </div>
      </section>
    )
  }

  if (!plan.customDomain) {
    return (
      <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <LockIcon className="mt-0.5 h-5 w-5 shrink-0 text-steel" />
          <div>
            <h2 className="font-display text-lg font-semibold text-navy">
              {t('adminDomainCustom')}
            </h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-steel">
              {t('adminDomainConnectBefore')} <code>shop.example.com</code>{t('adminDomainConnectAfter')}
            </p>
            <Link
              to="/admin/plan"
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline"
            >
              {t('adminViewPlans')}
              <ExternalLinkIcon className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>
    )
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-navy">{t('adminDomainCustom')}</h2>
            <p className="mt-0.5 text-xs text-steel">
              {t('adminDomainHint')}
            </p>
          </div>
          <Button
            type="button"
            variant="admin-secondary"
            size="sm"
            shape="rounded"
            loading={loading}
            onClick={() => void load()}
          >
            <RefreshIcon className="h-4 w-4" />
            {t('adminCheckStatus')}
          </Button>
        </div>

        {error && <Alert tone="error" className="mt-4">{error}</Alert>}

        {domain ? (
          <div className="mt-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-navy" dir="ltr">{domain.hostname}</span>
              <Badge tone={STATUS_TONES[domain.status]}>
                {t(STATUS_LABEL_KEYS[domain.status])}
              </Badge>
            </div>

            {domain.status === 'active' && (
              <Alert tone="success" title={t('adminDomainLive')}>
                {t('adminDomainLiveBefore')} <span dir="ltr">{domain.hostname}</span>{t('adminDomainLiveAfter')}
              </Alert>
            )}

            {domain.status === 'pending_dns' && (
              <div className="rounded-lg border border-edge bg-frost/40 p-4 text-sm text-navy">
                <p className="font-semibold">{t('adminDomainDnsTitle')}</p>
                <p className="mt-1 text-steel">
                  {t('adminDomainDnsHint')}
                </p>
                <dl className="mt-3 grid gap-2 text-[0.8rem] sm:grid-cols-[auto_1fr]">
                  <dt className="font-semibold">{t('adminDomainNameHost')}</dt>
                  <dd className="break-all" dir="ltr">{domain.hostname}</dd>
                  <dt className="font-semibold">{t('adminDomainValueTarget')}</dt>
                  <dd className="break-all" dir="ltr">{platformHostname()}</dd>
                </dl>
                {domain.txtName && domain.txtValue && (
                  <p className="mt-3 break-all text-[0.75rem] text-steel" dir="ltr">
                    Cloudflare verification TXT: {domain.txtName} = {domain.txtValue}
                  </p>
                )}
                <p className="mt-3 text-steel">
                  {t('adminDomainDnsWait')}
                </p>
              </div>
            )}

            {domain.status === 'cleanup_failed' && (
              <Alert tone="warning" title={t('adminDomainCleanupFailed')}>
                <p>{domain.lastError || t('adminRemoveDnsRetry')}</p>
                <Button
                  type="button"
                  variant="admin-secondary"
                  size="sm"
                  shape="rounded"
                  className="mt-3"
                  loading={busy}
                  onClick={handleRetry}
                >
                  {t('adminRetryCleanup')}
                </Button>
              </Alert>
            )}

            {domain.status === 'error' && domain.lastError && (
              <Alert tone="warning" title={t('adminDomainProblem')}>
                {domain.lastError}
              </Alert>
            )}

            <Button
              type="button"
              variant="danger"
              size="sm"
              shape="rounded"
              loading={busy}
              onClick={() => setConfirmRemove(true)}
            >
              <TrashIcon className="h-4 w-4" />
              {t('adminRemoveDomain')}
            </Button>
          </div>
        ) : !loading ? (
          <div className="mt-5">
            <Input
              label={t('adminDomainName')}
              placeholder="shop.example.com"
              value={hostname}
              onChange={(event) => {
                setHostname(event.target.value)
                setFieldError(null)
              }}
              error={fieldError ?? undefined}
              hint={t('adminDomainNameHint')}
              dir="ltr"
            />
            <Button
              type="button"
              variant="admin"
              size="sm"
              shape="rounded"
              className="mt-4"
              loading={busy}
              onClick={handleAdd}
            >
              <CheckCircleIcon className="h-4 w-4" />
              {t('adminAddDomain')}
            </Button>
          </div>
        ) : null}
      </section>

      <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
        <h2 className="font-display text-lg font-semibold text-navy">{t('adminHowItWorks')}</h2>
        <ol className="mt-3 list-decimal space-y-2 ps-5 text-sm leading-6 text-steel">
          <li>{t('adminDomainStep1')}</li>
          <li>{t('adminDomainStep2')}</li>
          <li>{t('adminDomainStep3')}</li>
        </ol>
        <p className="mt-4 text-xs leading-5 text-steel">
          {t('adminDomainSafetyBefore')} <code>/s/{store?.slug}</code>{' '}
          {t('adminDomainSafetyAfter')}
        </p>
      </section>

      <ConfirmDialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        onConfirm={handleRemove}
        title={t('adminRemoveDomainTitle')}
        description={
          <>
            {t('adminDomainDetachBefore')} <span dir="ltr">{domain?.hostname}</span>{t('adminDomainDetachAfter')}
          </>
        }
        confirmLabel={t('adminRemoveDomain')}
        tone="danger"
        loading={busy}
      />
    </div>
  )
}
