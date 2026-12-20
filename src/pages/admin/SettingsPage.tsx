import { useSearchParams } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { CheckIcon } from '../../components/ui/icons'
import { PageHeader } from '../../components/ui/PageHeader'
import { Skeleton } from '../../components/ui/Skeleton'
import { useStoreSettingsContext } from '../../context/StoreSettingsContext'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { ContactOpeningTab } from './settings/ContactOpeningTab'
import { CustomizationTab } from './settings/CustomizationTab'
import { DeliveryPaymentTab } from './settings/DeliveryPaymentTab'
import { SettingsFormProvider, useSettingsForm } from './settings/form'
import {
  isSettingsTabId,
  SettingsTabs,
  type SettingsTabId,
} from './settings/SettingsTabs'

function SettingsContent({
  activeTab,
  onSelect,
  error,
  onRetry,
}: {
  activeTab: SettingsTabId
  onSelect: (id: SettingsTabId) => void
  error: string | null
  onRetry: () => void
}) {
  const { saving, formError, handleSubmit } = useSettingsForm()

  return (
    <div>
      <PageHeader
        eyebrow="Configuration"
        title="Store settings"
        description="Customize your storefront, set delivery and payment options, and manage contact details and opening status."
        actions={
          <Button
            type="submit"
            form="settings-form"
            variant="admin"
            shape="rounded"
            size="sm"
            loading={saving}
          >
            <CheckIcon className="h-4 w-4" />
            Save settings
          </Button>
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

      <SettingsTabs active={activeTab} onSelect={onSelect} />

      <form id="settings-form" onSubmit={handleSubmit} noValidate className="mt-5">
        <div
          role="tabpanel"
          id={`settings-panel-${activeTab}`}
          aria-labelledby={`settings-tab-${activeTab}`}
        >
          {activeTab === 'customization' && <CustomizationTab />}
          {activeTab === 'delivery' && <DeliveryPaymentTab />}
          {activeTab === 'contact' && <ContactOpeningTab />}
        </div>

        {formError && <Alert tone="error" className="mt-5">{formError}</Alert>}

        <div className="mt-5 flex flex-col items-center gap-1">
          <Button type="submit" variant="admin" shape="rounded" loading={saving}>
            <CheckIcon className="h-4 w-4" />
            {saving ? 'Saving…' : 'Save settings'}
          </Button>
          <p className="text-center text-[0.68rem] leading-5 text-steel">
            Changes take effect on the storefront immediately after saving.
          </p>
        </div>
      </form>
    </div>
  )
}

export function SettingsPage() {
  useDocumentTitle('Store settings')
  const { settings, store, storeId, loading, error, refresh } = useStoreSettingsContext()
  const [searchParams, setSearchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const activeTab: SettingsTabId = isSettingsTabId(tabParam) ? tabParam : 'customization'

  if (loading && !settings) {
    return (
      <div>
        <Skeleton className="h-8 w-56 rounded-lg bg-frost" />
        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <Skeleton className="h-72 rounded-xl bg-frost" />
          <Skeleton className="h-72 rounded-xl bg-frost" />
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
      <SettingsContent
        activeTab={activeTab}
        onSelect={(id) => setSearchParams({ tab: id }, { replace: true })}
        error={error}
        onRetry={refresh}
      />
    </SettingsFormProvider>
  )
}
