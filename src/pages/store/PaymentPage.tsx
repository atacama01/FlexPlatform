import { Link, useParams } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { Button, buttonStyles } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import {
  ArrowLeftIcon,
  CopyIcon,
  CreditCardIcon,
  MailIcon,
  PhoneIcon,
} from '../../components/ui/icons'
import { Skeleton } from '../../components/ui/Skeleton'
import { useToast } from '../../context/ToastContext'
import { useStoreLanguage } from '../../context/StoreLanguageContext'
import { useStorePath, useStoreSettingsContext } from '../../context/StoreSettingsContext'
import { useAsyncData } from '../../hooks/useAsyncData'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { copyText } from '../../lib/clipboard'
import { errorMessage } from '../../lib/errors'
import { fetchPublicPaymentPage } from '../../lib/settings'
import { StoreLogo } from '../../components/brand/StoreLogo'
import { LtrText } from '../../components/ui/LtrText'
import type { PublicPaymentMethod } from '../../types/domain'

function PaymentMethodCard({
  method,
  index,
}: {
  method: PublicPaymentMethod
  index: number
}) {
  const { showToast } = useToast()
  const { t } = useStoreLanguage()

  const copy = async (value: string, label: string) => {
    const copied = await copyText(value)
    showToast(
      copied
        ? t('copied', { label })
        : t('couldNotCopy', { label: label.toLowerCase() }),
      copied ? 'success' : 'error',
    )
  }

  return (
    <div className="surface p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-accent">
            {t('method')} {index + 1}
          </p>
          <h2 className="mt-1 font-display text-xl font-semibold text-navy">
            {method.label}
          </h2>
        </div>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-frost/70 text-brand">
          <CreditCardIcon className="h-5 w-5" />
        </span>
      </div>

      <dl className="mt-5 space-y-3 text-sm">
        <div>
          <dt className="text-[0.68rem] font-semibold uppercase tracking-wide text-steel">
            {t('accountHolder')}
          </dt>
          <dd className="mt-0.5 font-medium text-navy">{method.holder_name}</dd>
        </div>
        {method.bank_name && (
          <div>
            <dt className="text-[0.68rem] font-semibold uppercase tracking-wide text-steel">
              {t('bank')}
            </dt>
            <dd className="mt-0.5 font-medium text-navy">{method.bank_name}</dd>
          </div>
        )}
        <div>
          <dt className="text-[0.68rem] font-semibold uppercase tracking-wide text-steel">
            {t('accountNumber')}
          </dt>
          <dd className="mt-1 flex flex-wrap items-center gap-2">
            <span className="rounded-lg border border-edge bg-ice/60 px-3 py-1.5 font-mono text-[0.86rem] font-semibold tracking-wide text-navy" dir="ltr">
              <LtrText className="font-mono">{method.account_number}</LtrText>
            </span>
            <Button
              size="sm"
              variant="outline"
              shape="rounded"
              onClick={() => void copy(method.account_number, 'Account number')}
            >
              <CopyIcon className="h-3.5 w-3.5" />
              {t('copy')}
            </Button>
          </dd>
        </div>
      </dl>

      {method.instructions && (
        <div className="mt-5 rounded-xl border border-edge bg-ice/50 px-4 py-3">
          <p className="text-[0.68rem] font-semibold uppercase tracking-wide text-steel">
            {t('instructions')}
          </p>
          <p className="mt-1 whitespace-pre-line text-sm leading-6 text-navy/80">
            {method.instructions}
          </p>
        </div>
      )}
    </div>
  )
}

export function PaymentPage() {
  const { slug } = useParams<{ slug: string }>()
  const { storeSlug } = useStoreSettingsContext()
  const storePath = useStorePath()
  const { t } = useStoreLanguage()
  const { data, loading, error, refresh } = useAsyncData(
    () => (slug ? fetchPublicPaymentPage(storeSlug, slug) : Promise.resolve(null)),
    [slug, storeSlug],
  )
  const storeName = data?.store.name || t('store')
  useDocumentTitle(t('paymentDetails'), storeName)

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
        <Skeleton className="h-20 w-full rounded-2xl" />
        <Skeleton className="mt-6 h-56 w-full rounded-2xl" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <Alert tone="error" title={t('paymentDetails')}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{errorMessage(error)}</span>
            <Button variant="outline" size="sm" onClick={refresh}>
              {t('tryAgain')}
            </Button>
          </div>
        </Alert>
      </div>
    )
  }

  if (!data || data.methods.length === 0) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <EmptyState
          icon={<CreditCardIcon className="h-6 w-6" />}
          title={t('paymentPageUnavailable')}
          description={t('paymentPageUnavailableDescription')}
          action={
            <Link to={storePath('/')} className={buttonStyles({ variant: 'outline' })}>
              {t('backToShop')}
            </Link>
          }
        />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <Link
        to={storePath('/')}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-steel hover:text-brand"
      >
        <ArrowLeftIcon className="h-3.5 w-3.5 rtl:-scale-x-100" />
        {t('backToShop')}
      </Link>

      <div className="mt-6 flex flex-col gap-5 border-b border-edge pb-8 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <StoreLogo
            name={storeName}
            logoUrl={data.store.logo_url}
            size="lg"
          />
          <div>
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-accent">
              {t('paymentDetails')}
            </p>
            <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-navy">
              {storeName}
            </h1>
            <p className="mt-1 max-w-xl text-sm leading-6 text-steel">
              {data.store.description ||
                t('useMethodBelow')}
            </p>
          </div>
        </div>
      </div>

      <Alert tone="info" className="mt-6" title={t('beforeTransfer')}>
        <p>
          {t('transferInstructions')}
        </p>
      </Alert>

      <div className="mt-6 grid gap-5 md:grid-cols-2">
        {data.methods.map((method, index) => (
          <PaymentMethodCard
            key={`${method.label}-${index}`}
            method={method}
            index={index}
          />
        ))}
      </div>

      {(data.store.contact_phone || data.store.contact_email) && (
        <div className="mt-8 rounded-2xl border border-edge bg-paper/70 p-5">
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-steel">
            {t('needHelp')}
          </p>
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {data.store.contact_phone && (
              <a
                href={`tel:${data.store.contact_phone.replace(/\s/g, '')}`}
                className="inline-flex items-center gap-2 font-medium text-navy hover:text-brand"
                dir="ltr"
              >
                <PhoneIcon className="h-4 w-4 text-brand" />
                <LtrText>{data.store.contact_phone}</LtrText>
              </a>
            )}
            {data.store.contact_email && (
              <a
                href={`mailto:${data.store.contact_email}`}
                className="inline-flex items-center gap-2 break-all font-medium text-navy hover:text-brand"
              >
                <MailIcon className="h-4 w-4 text-brand" />
                {data.store.contact_email}
              </a>
            )}
          </div>
        </div>
      )}

      <p className="mt-8 text-center text-xs leading-5 text-steel">
        {t('paymentDetailsMayChange')}
      </p>
    </div>
  )
}
