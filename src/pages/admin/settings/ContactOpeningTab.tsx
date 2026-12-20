import { Badge } from '../../../components/ui/Badge'
import { Input, Textarea } from '../../../components/ui/Fields'
import { LockIcon, StoreIcon } from '../../../components/ui/icons'
import { useAuth } from '../../../context/AuthContext'
import { SettingToggle, useSettingsForm } from './form'

export function ContactOpeningTab() {
  const { form, setField, fieldErrors } = useSettingsForm()
  const { user, profile } = useAuth()

  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-navy">
              Opening status
            </h2>
            <p className="mt-0.5 text-xs text-steel">
              Closing the store hides checkout but keeps browsing available.
            </p>
          </div>
          <Badge tone={form.isOpen ? 'success' : 'warning'}>
            {form.isOpen ? 'Open' : 'Closed'}
          </Badge>
        </div>

        <div className="mt-4 space-y-4">
          <SettingToggle
            checked={form.isOpen}
            onChange={(checked) => setField('isOpen', checked)}
            label="Accept orders"
            description="When off, customers can browse but cannot place an order."
          />
          <Textarea
            variant="admin"
            label="Closed message"
            rows={3}
            maxLength={1000}
            value={form.closedMessage}
            onChange={(event) => setField('closedMessage', event.target.value)}
            error={fieldErrors.closedMessage}
            hint="Shown in the banner while the store is closed."
            placeholder="We are taking a short break and will be back soon."
          />
        </div>
      </section>

      <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <StoreIcon className="h-4 w-4 text-steel" />
          <h2 className="font-display text-lg font-semibold text-navy">
            Contact details
          </h2>
        </div>
        <div className="mt-4 space-y-4">
          <Input
            variant="admin"
            label="Phone number"
            type="tel"
            maxLength={40}
            value={form.contactPhone}
            onChange={(event) => setField('contactPhone', event.target.value)}
            error={fieldErrors.contactPhone}
            placeholder="05 00 00 00 00"
            hint="Shown in the footer and on the payment page."
          />
          <Input
            variant="admin"
            label="Email address"
            type="email"
            maxLength={254}
            value={form.contactEmail}
            onChange={(event) => setField('contactEmail', event.target.value)}
            error={fieldErrors.contactEmail}
            placeholder="hello@example.com"
            hint="Public address shown to customers."
          />
          <Input
            variant="admin"
            label="Order notification email"
            type="email"
            maxLength={254}
            value={form.notificationEmail}
            onChange={(event) => setField('notificationEmail', event.target.value)}
            error={fieldErrors.notificationEmail}
            placeholder="orders@example.com"
            hint="Where new-order emails go on Starter and Pro. Leave empty to use your account email."
          />
        </div>
      </section>

      <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm lg:col-span-2">
        <div className="flex items-center gap-2">
          <LockIcon className="h-4 w-4 text-steel" />
          <h2 className="font-display text-lg font-semibold text-navy">
            Seller account
          </h2>
        </div>
        <div className="mt-4 rounded-lg bg-frost/30 p-3.5 text-sm">
          <p className="font-semibold text-navy">
            {profile?.full_name || 'Seller'}
          </p>
          <p className="mt-0.5 break-all text-xs text-steel">{user?.email}</p>
          <Badge tone="brand" className="mt-2">
            Dashboard access
          </Badge>
        </div>
        <p className="mt-3 text-xs leading-5 text-steel">
          Passwords and account recovery are managed in Supabase Authentication.
          There is no public registration.
        </p>
      </section>
    </div>
  )
}
