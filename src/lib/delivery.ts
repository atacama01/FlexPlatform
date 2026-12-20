import type {
  CheckoutFlags,
  DeliveryMethod,
  ShippingRate,
  StoreSettings,
  PaymentMethod,
} from '../types/domain'

export interface DeliveryOption {
  method: DeliveryMethod
  label: string
  fee: number
  hint: string
}

export function getDeliveryOptions(
  settings: Pick<
    StoreSettings,
    'home_delivery_enabled' | 'pickup_point_enabled'
  >,
  rate: ShippingRate | null,
): DeliveryOption[] {
  if (!rate) return []

  const options: DeliveryOption[] = []
  if (settings.home_delivery_enabled && rate.home_fee_dzd !== null) {
    options.push({
      method: 'HOME',
      label: 'Home delivery',
      fee: rate.home_fee_dzd,
      hint: 'Delivered to the address you provide.',
    })
  }
  if (settings.pickup_point_enabled && rate.pickup_fee_dzd !== null) {
    options.push({
      method: 'PICKUP',
      label: 'Pickup point',
      fee: rate.pickup_fee_dzd,
      hint: 'Collect from the pickup point arranged by the store.',
    })
  }
  return options
}

export function getShippingFee(
  settings: Pick<
    StoreSettings,
    'home_delivery_enabled' | 'pickup_point_enabled'
  >,
  rate: ShippingRate | null,
  method: DeliveryMethod | '',
): number | null {
  if (!rate || !method) return null
  if (method === 'HOME') {
    return settings.home_delivery_enabled ? rate.home_fee_dzd : null
  }
  return settings.pickup_point_enabled ? rate.pickup_fee_dzd : null
}

export interface PaymentOption {
  method: PaymentMethod
  label: string
  hint: string
}

export function getPaymentOptions(
  settings: Pick<StoreSettings, 'cash_on_delivery_enabled'>,
  flags: CheckoutFlags | null,
): PaymentOption[] {
  const options: PaymentOption[] = []
  if (settings.cash_on_delivery_enabled) {
    options.push({
      method: 'COD',
      label: 'Cash on delivery',
      hint: 'Pay the delivery agent when your order arrives.',
    })
  }
  if (flags?.manual_payment_available) {
    options.push({
      method: 'MANUAL',
      label: 'Bank transfer / CCP',
      hint: 'Use the store payment details after placing the order.',
    })
  }
  return options
}

export function calculateSubtotal(
  items: Array<{ price: number; quantity: number }>,
): number {
  return items.reduce(
    (sum, item) =>
      sum + Math.max(0, Math.round(item.price)) * Math.max(0, Math.round(item.quantity)),
    0,
  )
}
