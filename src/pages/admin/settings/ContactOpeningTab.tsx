import { Badge } from '../../../components/ui/Badge'
import { Input, Textarea } from '../../../components/ui/Fields'
import { LockIcon, StoreIcon } from '../../../components/ui/icons'
import { useAuth } from '../../../context/AuthContext'
import { SettingToggle, useSettingsForm } from './form'
import { useStoreLanguage } from '../../../context/StoreLanguageContext'

export function ContactOpeningTab() {
  const { t } = useStoreLanguage()
  const { form, setField, fieldErrors } = useSettingsForm()
  const { user, profile } = useAuth()

  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-navy">
              {t('adminOpeningStatus')}
            </h2>
            <p className="mt-0.5 text-xs text-steel">
              {t('adminOpeningStatusHint')}
            </p>
          </div>
          <Badge tone={form.isOpen ? 'success' : 'warning'}>
            {form.isOpen ? t('adminOpen') : t('adminClosed')}
          </Badge>
        </div>

        <div className="mt-4 space-y-4">
          <SettingToggle
            checked={form.isOpen}
            onChange={(checked) => setField('isOpen', checked)}
            label={t('adminAcceptOrders')}
            description={t('adminAcceptOrdersHint')}
          />
          <Textarea
            variant="admin"
            label={t('adminClosedMessage')}
            rows={3}
            maxLength={1000}
            value={form.closedMessage}
            onChange={(event) => setField('closedMessage', event.target.value)}
            error={fieldErrors.closedMessage}
            hint={t('adminClosedMessageHint')}
            placeholder={t('adminClosedPlaceholder')}
          />
        </div>
      </section>

      <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <StoreIcon className="h-4 w-4 text-steel" />
          <h2 className="font-display text-lg font-semibold text-navy">
            {t('adminContactDetails')}
          </h2>
        </div>
        <div className="mt-4 space-y-4">
          <Input
            variant="admin"
            label={t('adminPhoneLabel')}
            type="tel"
            maxLength={40}
            value={form.contactPhone}
            onChange={(event) => setField('contactPhone', event.target.value)}
            error={fieldErrors.contactPhone}
            placeholder="05 00 00 00 00"
            hint={t('adminPhoneShownFooter')}
          />
          <Input
            variant="admin"
            label={t('adminEmailAddress')}
            type="email"
            maxLength={254}
            value={form.contactEmail}
            onChange={(event) => setField('contactEmail', event.target.value)}
            error={fieldErrors.contactEmail}
            placeholder="hello@example.com"
            hint={t('adminPublicEmailHint')}
          />
          <Input
            variant="admin"
            label={t('adminNotificationEmail')}
            type="email"
            maxLength={254}
            value={form.notificationEmail}
            onChange={(event) => setField('notificationEmail', event.target.value)}
            error={fieldErrors.notificationEmail}
            placeholder="orders@example.com"
            hint={t('adminNotificationEmailHint')}
          />
        </div>
      </section>

      <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm lg:col-span-2">
        <div className="flex items-center gap-2">
          <LockIcon className="h-4 w-4 text-steel" />
          <h2 className="font-display text-lg font-semibold text-navy">
            {t('adminSellerAccount')}
          </h2>
        </div>
        <div className="mt-4 rounded-lg bg-frost/30 p-3.5 text-sm">
          <p className="font-semibold text-navy">
            {profile?.full_name || t('adminSeller')}
          </p>
          <p className="mt-0.5 break-all text-xs text-steel">{user?.email}</p>
          <Badge tone="brand" className="mt-2">
            {t('adminDashboardAccess')}
          </Badge>
        </div>
        <p className="mt-3 text-xs leading-5 text-steel">
          {t('adminPasswordManagedHint')}
        </p>
      </section>
    </div>
  )
}
