import { Link } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { Button, buttonStyles } from '../../components/ui/Button'
import { CheckIcon, SettingsIcon } from '../../components/ui/icons'
import { PageHeader } from '../../components/ui/PageHeader'
import { Skeleton } from '../../components/ui/Skeleton'
import { useStoreSettingsContext } from '../../context/StoreSettingsContext'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { CustomizationTab } from './settings/CustomizationTab'
import { SettingsFormProvider, useSettingsForm } from './settings/form'

function CustomizationContent({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  const { saving, formError, handleSubmit } = useSettingsForm()

  return (
    <div>
      <PageHeader
        eyebrow="Customization"
        title="Store customization"
        description="Your logo, name, description, colors, and mascot. Changes apply across the whole storefront, including dark mode."
        actions={
          <>
            <Link
              to="/admin/settings?tab=customization"
              className={buttonStyles({ variant: 'admin-secondary', shape: 'rounded', size: 'sm' })}
            >
              <SettingsIcon className="h-4 w-4" />
              All settings
            </Link>
            <Button
              type="submit"
              form="customization-form"
              variant="admin"
              shape="rounded"
              size="sm"
              loading={saving}
            >
              <CheckIcon className="h-4 w-4" />
              Save changes
            </Button>
          </>
        }
      />

      {error && (
        <Alert tone="warning" className="mt-5" title="Latest settings could not be refreshed">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <Button variant="admin-secondary" size="sm" shape="rounded" onClick={onRetry}>
              Try again
            </Button>
          </div>
        </Alert>
      )}

      <form id="customization-form" onSubmit={handleSubmit} noValidate className="mt-6">
        <CustomizationTab />
        {formError && <Alert tone="error" className="mt-5">{formError}</Alert>}
      </form>

      <p className="mt-4 text-center text-[0.68rem] leading-5 text-steel">
        Changes take effect on the storefront immediately after saving.
      </p>
    </div>
  )
}

export function CustomizationPage() {
  useDocumentTitle('Store customization')
  const { settings, store, storeId, loading, error, refresh } = useStoreSettingsContext()

  if (loading && !settings) {
    return (
      <div>
        <Skeleton className="h-8 w-56 rounded-lg bg-frost" />
        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <Skeleton className="h-80 rounded-xl bg-frost" />
          <Skeleton className="h-80 rounded-xl bg-frost" />
        </div>
      </div>
    )
  }

  if (error && !settings) {
    return (
      <Alert tone="error" title="Store settings could not be loaded">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <span>{error}</span>
          <Button variant="admin-secondary" size="sm" shape="rounded" onClick={refresh}>
            Try again
          </Button>
        </div>
      </Alert>
    )
  }

  if (!settings || !storeId) {
    return (
      <div>
        <Skeleton className="h-8 w-56 rounded-lg bg-frost" />
        <Skeleton className="mt-6 h-96 rounded-xl bg-frost" />
      </div>
    )
  }

  return (
    <SettingsFormProvider
      key={`${storeId}:${settings.updated_at}`}
      settings={settings}
      store={store}
      storeId={storeId}
    >
      <CustomizationContent error={error} onRetry={refresh} />
    </SettingsFormProvider>
  )
}
