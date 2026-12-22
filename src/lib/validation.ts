import { z } from 'zod'
import type { DeliveryMethod } from '../types/domain'

export function normalizePhone(value: string): string {
  let digits = value.replace(/[^\d+]/g, '')
  if (digits.startsWith('+213')) digits = `0${digits.slice(4)}`
  else if (digits.startsWith('00213')) digits = `0${digits.slice(5)}`
  else if (digits.startsWith('213') && digits.length === 12) {
    digits = `0${digits.slice(3)}`
  }
  return digits.replace(/\+/g, '')
}

export function isValidAlgerianPhone(value: string): boolean {
  return /^0(?:[2-4]\d{7}|[5-7]\d{8})$/.test(normalizePhone(value))
}

export interface CheckoutFormValues {
  fullName: string
  phone: string
  wilayaCode: string
  commune: string
  address: string
  email: string
  notes: string
  deliveryMethod: DeliveryMethod | ''
  paymentMethod: 'COD'
}

export const emptyCheckoutForm: CheckoutFormValues = {
  fullName: '',
  phone: '',
  wilayaCode: '',
  commune: '',
  address: '',
  email: '',
  notes: '',
  deliveryMethod: '',
  paymentMethod: 'COD',
}

const checkoutSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Enter your full name.')
    .max(120, 'Name is too long.'),
  phone: z
    .string()
    .trim()
    .min(1, 'Enter your phone number.')
    .refine(isValidAlgerianPhone, 'Enter a valid Algerian phone number.'),
  wilayaCode: z
    .string()
    .min(1, 'Choose a wilaya.')
    .refine(
      (value) => Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 69,
      'Choose a valid wilaya.',
    ),
  commune: z
    .string()
    .trim()
    .min(2, 'Enter your commune.')
    .max(100, 'Commune is too long.'),
  address: z
    .string()
    .trim()
    .min(5, 'Enter a detailed delivery address.')
    .max(300, 'Address is too long.'),
  email: z
    .string()
    .trim()
    .max(254, 'Email is too long.')
    .refine(
      (value) => value === '' || z.string().email().safeParse(value).success,
      'Enter a valid email address or leave it empty.',
    ),
  notes: z.string().trim().max(1000, 'Notes are too long.'),
  deliveryMethod: z.enum(['HOME', 'PICKUP'], {
    message: 'Choose a delivery method.',
  }),
  paymentMethod: z.literal('COD'),
})

export type CheckoutFieldErrors = Partial<
  Record<keyof CheckoutFormValues, string>
>

export function validateCheckoutForm(
  values: CheckoutFormValues,
  translate?: (message: string) => string,
): {
  success: boolean
  errors: CheckoutFieldErrors
} {
  const result = checkoutSchema.safeParse(values)
  if (result.success) return { success: true, errors: {} }

  const errors: CheckoutFieldErrors = {}
  for (const issue of result.error.issues) {
    const field = issue.path[0] as keyof CheckoutFormValues | undefined
    if (field && !errors[field]) errors[field] = translate ? translate(issue.message) : issue.message
  }
  return { success: false, errors }
}

export const adminEmailSchema = z
  .string()
  .trim()
  .max(254)
  .refine(
    (value) => value === '' || z.string().email().safeParse(value).success,
    'Enter a valid email address.',
  )

interface NonNegativeIntegerMessages {
  wholeNumber?: (field: string) => string
  tooLarge?: (field: string) => string
}

export function parseNonNegativeInteger(
  value: string,
  fieldLabel: string,
  messages: NonNegativeIntegerMessages = {},
): { value: number | null; error: string | null } {
  const trimmed = value.trim()
  if (trimmed === '') return { value: null, error: null }
  if (!/^\d+$/.test(trimmed)) {
    return {
      value: null,
      error: messages.wholeNumber?.(fieldLabel) ?? `${fieldLabel} must be a whole number.`,
    }
  }
  const parsed = Number(trimmed)
  if (!Number.isSafeInteger(parsed)) {
    return {
      value: null,
      error: messages.tooLarge?.(fieldLabel) ?? `${fieldLabel} is too large.`,
    }
  }
  return { value: parsed, error: null }
}
