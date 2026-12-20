import { z } from 'zod'

const phoneRegex = /^0(?:[2-4]\d{7}|[5-7]\d{8})$/

export function normalizePhone(value: string): string {
  let digits = value.replace(/[^\d+]/g, '')
  if (digits.startsWith('+213')) digits = `0${digits.slice(4)}`
  else if (digits.startsWith('00213')) digits = `0${digits.slice(5)}`
  else if (digits.startsWith('213') && digits.length === 12) {
    digits = `0${digits.slice(3)}`
  }
  return digits.replace(/\+/g, '')
}

export const orderRequestSchema = z.object({
  idempotencyKey: z.string().uuid('Invalid idempotency key.'),
  storeId: z.string().uuid('Invalid store.'),
  customer: z.object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Enter your full name.')
      .max(120, 'Name is too long.'),
    phone: z
      .string()
      .trim()
      .min(1, 'Enter your phone number.')
      .transform(normalizePhone)
      .refine((value) => phoneRegex.test(value), 'Enter a valid Algerian phone number.'),
    email: z
      .string()
      .trim()
      .max(254, 'Email is too long.')
      .refine(
        (value) => value === '' || z.string().email().safeParse(value).success,
        'Enter a valid email address.',
      ),
    wilayaCode: z.number().int().min(1).max(58),
    commune: z.string().trim().min(2, 'Enter your commune.').max(100),
    address: z.string().trim().min(5, 'Enter a detailed address.').max(300),
    notes: z.string().trim().max(1000, 'Notes are too long.'),
  }),
  items: z
    .array(
      z.object({
        productId: z.string().uuid('Invalid product.'),
        quantity: z.number().int().min(1).max(99),
        tierQuantity: z.number().int().min(2).max(99).optional().nullable(),
      }),
    )
    .min(1, 'Your cart is empty.')
    .max(20, 'Too many products in one order.'),
  deliveryMethod: z.enum(['HOME', 'PICKUP']),
  paymentMethod: z.enum(['COD', 'MANUAL']),
  expectedSubtotalDzd: z.number().int().min(0).optional(),
  expectedShippingFeeDzd: z.number().int().min(0).optional(),
  website: z.string().max(200).optional(),
})

export type OrderRequest = z.infer<typeof orderRequestSchema>

export function validationFields(
  error: z.ZodError,
): Record<string, string> {
  const fields: Record<string, string> = {}
  for (const issue of error.issues) {
    const path = issue.path.map(String).join('.')
    if (!fields[path]) fields[path] = issue.message
  }
  return fields
}
