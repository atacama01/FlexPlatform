import type { ApiErrorBody, DeliveryMethod, OrderReceipt, PaymentMethod } from '../types/domain'

export class CheckoutApiError extends Error {
  code: string
  fields?: Record<string, string>

  constructor(message: string, code = 'UNKNOWN', fields?: Record<string, string>) {
    super(message)
    this.name = 'CheckoutApiError'
    this.code = code
    this.fields = fields
  }
}

export interface CreateOrderPayload {
  storeId: string
  idempotencyKey: string
  customer: {
    fullName: string
    phone: string
    email: string
    wilayaCode: number
    commune: string
    address: string
    notes: string
  }
  items: Array<{ productId: string; quantity: number; tierQuantity?: number | null }>
  deliveryMethod: DeliveryMethod
  paymentMethod: PaymentMethod
  expectedSubtotalDzd: number
  expectedShippingFeeDzd: number
  website?: string
}

export async function createOrder(payload: CreateOrderPayload): Promise<OrderReceipt> {
  const response = await fetch('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })

  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    // Keep the response check below as the source of truth.
  }

  if (!response.ok) {
    const apiError = body as ApiErrorBody | null
    throw new CheckoutApiError(
      apiError?.error?.message || 'The order could not be submitted. Please try again.',
      apiError?.error?.code || 'UNKNOWN',
      apiError?.error?.fields,
    )
  }

  const success = body as { order?: OrderReceipt } | null
  if (!success?.order) {
    throw new CheckoutApiError('The order response was incomplete. Please contact the store.')
  }
  return success.order
}
