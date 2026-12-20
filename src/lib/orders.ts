import type { OrderStatus } from '../types/domain'

export const ORDER_STATUSES: OrderStatus[] = [
  'NEW',
  'CONFIRMED',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
]

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  NEW: 'New',
  CONFIRMED: 'Confirmed',
  PROCESSING: 'Processing',
  SHIPPED: 'Shipped',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
}

export const ORDER_STATUS_HINTS: Partial<Record<OrderStatus, string>> = {
  NEW: 'Received, not reviewed yet.',
  CONFIRMED: 'Reviewed and accepted by the store.',
  PROCESSING: 'Being prepared for dispatch.',
  SHIPPED: 'Handed to the delivery service.',
  DELIVERED: 'Received by the customer.',
  CANCELLED: 'Final. Reserved stock is restored automatically.',
}

export const DELIVERY_METHOD_LABELS = {
  HOME: 'Home delivery',
  PICKUP: 'Pickup point',
} as const

export const PAYMENT_METHOD_LABELS = {
  COD: 'Cash on delivery',
  MANUAL: 'Bank transfer / CCP',
} as const
