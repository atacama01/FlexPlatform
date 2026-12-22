import { Link } from 'react-router-dom'
import { Textarea } from '../../../components/ui/Fields'
import { CreditCardIcon, TruckIcon } from '../../../components/ui/icons'
import { SettingToggle, useSettingsForm } from './form'
import { useStoreLanguage } from '../../../context/StoreLanguageContext'

export function DeliveryPaymentTab() {
  const { t } = useStoreLanguage()
  const { form, setField, fieldErrors } = useSettingsForm()

  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <TruckIcon className="h-4 w-4 text-steel" />
          <h2 className="font-display text-lg font-semibold text-navy">
            {t('adminDeliveryMethods')}
          </h2>
        </div>
        <div className="mt-4 space-y-3">
          <SettingToggle
            checked={form.homeDeliveryEnabled}
            onChange={(checked) => setField('homeDeliveryEnabled', checked)}
            label={t('homeDelivery')}
            description={t('adminHomeDeliveryHint')}
          />
          <SettingToggle
            checked={form.pickupPointEnabled}
            onChange={(checked) => setField('pickupPointEnabled', checked)}
            label={t('pickupPoint')}
            description={t('adminPickupPointHint')}
          />
          <Textarea
            variant="admin"
            label={t('adminPickupInstructions')}
            rows={4}
            maxLength={1000}
            value={form.pickupPointInfo}
            onChange={(event) => setField('pickupPointInfo', event.target.value)}
            error={fieldErrors.pickupPointInfo}
            hint={t('adminPickupRequiredHint')}
            placeholder={t('adminPickupPlaceholder')}
          />
        </div>
        <div className="mt-4 rounded-lg bg-frost/30 px-3 py-2.5">
          <p className="text-xs leading-5 text-steel">
            Fees are configured per wilaya in{' '}
            <Link to="/admin/shipping" className="font-semibold text-brand hover:underline">
              {t('adminShippingRates')}
            </Link>
            {t('adminDeliveryFeesNoteAfter')}
          </p>
        </div>
      </section>

      <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <CreditCardIcon className="h-4 w-4 text-steel" />
          <h2 className="font-display text-lg font-semibold text-navy">
            {t('adminPayOnDelivery')}
          </h2>
        </div>
        <div className="mt-4 rounded-lg border border-brand/20 bg-brand/5 p-4">
          <p className="text-sm font-semibold text-navy">{t('adminCodTitle')}</p>
          <p className="mt-1 text-xs leading-5 text-steel">
            {t('adminCodDescription')}
          </p>
        </div>
      </section>
    </div>
  )
}
