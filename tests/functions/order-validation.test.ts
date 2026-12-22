import { describe, expect, it } from 'vitest'
import { orderRequestSchema } from '../../functions/_lib/validation'

const validOrder = {
  idempotencyKey: '00000000-0000-4000-8000-000000000001',
  storeId: '00000000-0000-4000-8000-000000000002',
  customer: {
    fullName: 'Amina Benali',
    phone: '0555123456',
    email: '',
    wilayaCode: 16,
    commune: 'Bab Ezzouar',
    address: '12 Rue des Oliviers, building B',
    notes: '',
  },
  items: [
    {
      productId: '00000000-0000-4000-8000-000000000003',
      quantity: 1,
    },
  ],
  deliveryMethod: 'HOME',
  paymentMethod: 'COD',
}

describe('orderRequestSchema payment method', () => {
  it('accepts pay-on-delivery orders', () => {
    expect(orderRequestSchema.safeParse(validOrder).success).toBe(true)
  })

  it('rejects manual payment orders', () => {
    const result = orderRequestSchema.safeParse({
      ...validOrder,
      paymentMethod: 'MANUAL',
    })

    expect(result.success).toBe(false)
  })
})
