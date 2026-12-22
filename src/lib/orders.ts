import type { OrderStatus } from '../types/domain'

export const ORDER_STATUSES: OrderStatus[] = [
  'NEW',
  'CONFIRMED',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
]

type LabelTranslator = (key: string) => string

let translateLabel: LabelTranslator = (key) => key

/** Wired by StoreLanguageProvider so labels follow the active store language. */
export function setOrderLabelTranslator(translator: LabelTranslator) {
  translateLabel = translator
}

const STATUS_LABEL_KEYS: Record<OrderStatus, string> = {
  NEW: 'adminStatusNew',
  CONFIRMED: 'adminStatusConfirmed',
  PROCESSING: 'adminStatusProcessing',
  SHIPPED: 'adminStatusShipped',
  DELIVERED: 'adminStatusDelivered',
  CANCELLED: 'adminStatusCancelled',
}

const STATUS_HINT_KEYS: Partial<Record<OrderStatus, string>> = {
  NEW: 'adminStatusHintNew',
  CONFIRMED: 'adminStatusHintConfirmed',
  PROCESSING: 'adminStatusHintProcessing',
  SHIPPED: 'adminStatusHintShipped',
  DELIVERED: 'adminStatusHintDelivered',
  CANCELLED: 'adminStatusHintCancelled',
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  get NEW() { return translateLabel(STATUS_LABEL_KEYS.NEW) },
  get CONFIRMED() { return translateLabel(STATUS_LABEL_KEYS.CONFIRMED) },
  get PROCESSING() { return translateLabel(STATUS_LABEL_KEYS.PROCESSING) },
  get SHIPPED() { return translateLabel(STATUS_LABEL_KEYS.SHIPPED) },
  get DELIVERED() { return translateLabel(STATUS_LABEL_KEYS.DELIVERED) },
  get CANCELLED() { return translateLabel(STATUS_LABEL_KEYS.CANCELLED) },
}

export const ORDER_STATUS_HINTS: Partial<Record<OrderStatus, string>> = {
  get NEW() { return translateLabel(STATUS_HINT_KEYS.NEW as string) },
  get CONFIRMED() { return translateLabel(STATUS_HINT_KEYS.CONFIRMED as string) },
  get PROCESSING() { return translateLabel(STATUS_HINT_KEYS.PROCESSING as string) },
  get SHIPPED() { return translateLabel(STATUS_HINT_KEYS.SHIPPED as string) },
  get DELIVERED() { return translateLabel(STATUS_HINT_KEYS.DELIVERED as string) },
  get CANCELLED() { return translateLabel(STATUS_HINT_KEYS.CANCELLED as string) },
}

export const DELIVERY_METHOD_LABELS = {
  get HOME() { return translateLabel('homeDelivery') },
  get PICKUP() { return translateLabel('pickupPoint') },
} as const

export const PAYMENT_METHOD_LABELS = {
  get COD() { return translateLabel('adminPaymentCod') },
  get MANUAL() { return translateLabel('adminPaymentManual') },
} as const
