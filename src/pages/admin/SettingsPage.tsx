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
import { DomainTab } from './settings/DomainTab'
import { SettingsFormProvider, useSettingsForm } from './settings/form'
import {
  isSettingsTabId,
  SettingsTabs,
  type SettingsTabId,
} from './settings/SettingsTabs'
import { useStoreLanguage } from '../../context/StoreLanguageContext'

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
  const { t } = useStoreLanguage()

  return (
    <div>
      <PageHeader
        eyebrow={t('adminConfiguration')}
        title={t('adminStoreSettings')}
        description={t('adminSettingsDesc')}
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
            {t('adminSaveSettings')}
          </Button>
        }
      />

      {error && (
        <Alert tone="warning" className="mt-5" title={t('adminLatestSettingsError')}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <Button variant="admin-secondary" size="sm" shape="rounded" onClick={onRetry}>
              {t('adminTryAgain')}
            </Button>
          </div>
        </Alert>
      )}

      <SettingsTabs active={activeTab} onSelect={onSelect} />

      {activeTab === 'domain' ? (
        <div className="mt-5">
          <div
            role="tabpanel"
            id={`settings-panel-${activeTab}`}
            aria-labelledby={`settings-tab-${activeTab}`}
          >
            <DomainTab />
          </div>
        </div>
      ) : (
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
              {saving ? t('adminSaving') : t('adminSaveSettings')}
            </Button>
            <p className="text-center text-[0.68rem] leading-5 text-steel">
              {t('adminSettingsSavedNote')}
            </p>
          </div>
        </form>
      )}
    </div>
  )
}

export function SettingsPage() {
  const { t } = useStoreLanguage()
  useDocumentTitle(t('adminStoreSettings'))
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
      <Alert tone="error" title={t('adminSettingsLoadError')}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <span>{error}</span>
          <Button variant="admin-secondary" size="sm" shape="rounded" onClick={refresh}>
            {t('adminTryAgain')}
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
