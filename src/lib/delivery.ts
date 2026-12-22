import type {
  DeliveryMethod,
  ShippingRate,
  StoreSettings,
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

export function calculateSubtotal(
  items: Array<{ price: number; quantity: number }>,
): number {
  return items.reduce(
    (sum, item) =>
      sum + Math.max(0, Math.round(item.price)) * Math.max(0, Math.round(item.quantity)),
    0,
  )
}
