import { Link } from 'react-router-dom'
import { Textarea } from '../../../components/ui/Fields'
import { CreditCardIcon, TruckIcon } from '../../../components/ui/icons'
import { SettingToggle, useSettingsForm } from './form'

export function DeliveryPaymentTab() {
  const { form, setField, fieldErrors } = useSettingsForm()

  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <TruckIcon className="h-4 w-4 text-steel" />
          <h2 className="font-display text-lg font-semibold text-navy">
            Delivery methods
          </h2>
        </div>
        <div className="mt-4 space-y-3">
          <SettingToggle
            checked={form.homeDeliveryEnabled}
            onChange={(checked) => setField('homeDeliveryEnabled', checked)}
            label="Home delivery"
            description="Offer delivery to the customer's address."
          />
          <SettingToggle
            checked={form.pickupPointEnabled}
            onChange={(checked) => setField('pickupPointEnabled', checked)}
            label="Pickup point"
            description="Offer collection from a point you arrange."
          />
          <Textarea
            variant="admin"
            label="Pickup instructions"
            rows={4}
            maxLength={1000}
            value={form.pickupPointInfo}
            onChange={(event) => setField('pickupPointInfo', event.target.value)}
            error={fieldErrors.pickupPointInfo}
            hint="Required when pickup is enabled. Shown at checkout and on the order."
            placeholder="Pickup is available from the shop at 12 Rue… Monday to Saturday, 9:00–17:00."
          />
        </div>
        <div className="mt-4 rounded-lg bg-frost/30 px-3 py-2.5">
          <p className="text-xs leading-5 text-steel">
            Fees are configured per wilaya in{' '}
            <Link to="/admin/shipping" className="font-semibold text-brand hover:underline">
              Shipping rates
            </Link>
            . A method is only offered where a fee exists.
          </p>
        </div>
      </section>

      <section className="admin-panel rounded-xl border border-edge bg-paper p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <CreditCardIcon className="h-4 w-4 text-steel" />
          <h2 className="font-display text-lg font-semibold text-navy">
            Payment
          </h2>
        </div>
        <div className="mt-4 space-y-3">
          <SettingToggle
            checked={form.cashOnDeliveryEnabled}
            onChange={(checked) => setField('cashOnDeliveryEnabled', checked)}
            label="Cash on delivery"
            description="Let customers pay the delivery agent when the order arrives."
          />
          <div className="rounded-lg border border-edge p-3.5">
            <p className="text-sm font-semibold text-navy">
              Manual bank transfer
            </p>
            <p className="mt-0.5 text-xs leading-5 text-steel">
              Managed from the payments page. It is offered only when the public
              page is enabled and at least one method is published.
            </p>
            <Link
              to="/admin/payments"
              className="mt-2 inline-flex text-xs font-semibold text-brand hover:underline"
            >
              Manage payment methods and QR code
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
