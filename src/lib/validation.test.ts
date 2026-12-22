import { describe, expect, it } from 'vitest'
import {
  emptyCheckoutForm,
  isValidAlgerianPhone,
  normalizePhone,
  parseNonNegativeInteger,
  validateCheckoutForm,
  type CheckoutFormValues,
} from './validation'

const validForm: CheckoutFormValues = {
  ...emptyCheckoutForm,
  fullName: 'Amina Benali',
  phone: '0555123456',
  wilayaCode: '16',
  commune: 'Bab Ezzouar',
  address: '12 Rue des Oliviers, building B',
  email: 'amina@example.com',
  notes: '',
  deliveryMethod: 'HOME',
  paymentMethod: 'COD',
}

describe('checkout defaults', () => {
  it('starts with pay on delivery selected', () => {
    expect(emptyCheckoutForm.paymentMethod).toBe('COD')
  })
})

describe('normalizePhone', () => {
  it('normalizes international Algerian prefixes', () => {
    expect(normalizePhone('+213 555 12 34 56')).toBe('0555123456')
    expect(normalizePhone('00213 555 12 34 56')).toBe('0555123456')
    expect(normalizePhone('213555123456')).toBe('0555123456')
  })

  it('strips spaces and punctuation', () => {
    expect(normalizePhone('05 55-12-34-56')).toBe('0555123456')
  })
})

describe('isValidAlgerianPhone', () => {
  it('accepts mobile and landline formats', () => {
    expect(isValidAlgerianPhone('0555123456')).toBe(true)
    expect(isValidAlgerianPhone('021234567')).toBe(true)
    expect(isValidAlgerianPhone('+213 555 12 34 56')).toBe(true)
  })

  it('rejects implausible numbers', () => {
    expect(isValidAlgerianPhone('12345')).toBe(false)
    expect(isValidAlgerianPhone('0155123456')).toBe(false)
    expect(isValidAlgerianPhone('055512345')).toBe(false)
  })
})

describe('validateCheckoutForm', () => {
  it('accepts a complete valid form', () => {
    expect(validateCheckoutForm(validForm)).toEqual({ success: true, errors: {} })
  })

  it('reports missing and invalid fields', () => {
    const result = validateCheckoutForm({
      ...validForm,
      fullName: '',
      phone: '123',
      wilayaCode: '99',
      address: 'x',
      email: 'not-an-email',
      deliveryMethod: '',
    })

    expect(result.success).toBe(false)
    expect(result.errors.fullName).toBeTruthy()
    expect(result.errors.phone).toBeTruthy()
    expect(result.errors.wilayaCode).toBeTruthy()
    expect(result.errors.address).toBeTruthy()
    expect(result.errors.email).toBeTruthy()
    expect(result.errors.deliveryMethod).toBeTruthy()
  })

  it('rejects manual payment because MVP checkout is pay-on-delivery only', () => {
    const result = validateCheckoutForm({
      ...validForm,
      paymentMethod: 'MANUAL',
    } as unknown as CheckoutFormValues)

    expect(result.success).toBe(false)
    expect(result.errors.paymentMethod).toBeTruthy()
  })

  it('allows an empty optional email', () => {
    expect(validateCheckoutForm({ ...validForm, email: '' }).success).toBe(true)
  })

  it('accepts wilaya codes through 69 and rejects 70', () => {
    expect(validateCheckoutForm({ ...validForm, wilayaCode: '69' }).success).toBe(true)
    expect(validateCheckoutForm({ ...validForm, wilayaCode: '70' }).success).toBe(false)
  })
})

describe('parseNonNegativeInteger', () => {
  it('parses whole numbers and treats empty input as unset', () => {
    expect(parseNonNegativeInteger('', 'Fee')).toEqual({ value: null, error: null })
    expect(parseNonNegativeInteger('0', 'Fee')).toEqual({ value: 0, error: null })
    expect(parseNonNegativeInteger('0012', 'Fee')).toEqual({ value: 12, error: null })
  })

  it('rejects decimals, negatives, and unsafe values', () => {
    expect(parseNonNegativeInteger('1.5', 'Fee').error).toBeTruthy()
    expect(parseNonNegativeInteger('-1', 'Fee').error).toBeTruthy()
    expect(parseNonNegativeInteger('9007199254740993', 'Fee').error).toBeTruthy()
  })
})
