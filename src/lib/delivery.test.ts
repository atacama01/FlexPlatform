import { describe, expect, it } from 'vitest'
import {
  calculateSubtotal,
  getDeliveryOptions,
  getPaymentOptions,
  getShippingFee,
} from './delivery'
import type { ShippingRate } from '../types/domain'

const rate: ShippingRate = {
  store_id: '00000000-0000-0000-0000-000000000001',
  wilaya_code: 16,
  wilaya_name: 'Alger',
  home_fee_dzd: 500,
  pickup_fee_dzd: 300,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

const settings = {
  home_delivery_enabled: true,
  pickup_point_enabled: true,
  cash_on_delivery_enabled: true,
}

describe('getDeliveryOptions', () => {
  it('returns enabled methods that have a fee', () => {
    const options = getDeliveryOptions(settings, rate)
    expect(options.map((option) => option.method)).toEqual(['HOME', 'PICKUP'])
    expect(options[0].fee).toBe(500)
    expect(options[1].fee).toBe(300)
  })

  it('omits disabled methods and unset fees', () => {
    expect(
      getDeliveryOptions(
        { home_delivery_enabled: false, pickup_point_enabled: true },
        { ...rate, pickup_fee_dzd: null },
      ),
    ).toEqual([])

    expect(
      getDeliveryOptions(
        { home_delivery_enabled: true, pickup_point_enabled: false },
        rate,
      ).map((option) => option.method),
    ).toEqual(['HOME'])
  })

  it('returns nothing without a configured wilaya rate', () => {
    expect(getDeliveryOptions(settings, null)).toEqual([])
  })
})

describe('getShippingFee', () => {
  it('returns the fee for the selected method', () => {
    expect(getShippingFee(settings, rate, 'HOME')).toBe(500)
    expect(getShippingFee(settings, rate, 'PICKUP')).toBe(300)
  })

  it('returns null when the method is disabled or unselected', () => {
    expect(getShippingFee(settings, rate, '')).toBeNull()
    expect(
      getShippingFee({ ...settings, home_delivery_enabled: false }, rate, 'HOME'),
    ).toBeNull()
    expect(
      getShippingFee(settings, { ...rate, pickup_fee_dzd: null }, 'PICKUP'),
    ).toBeNull()
  })
})

describe('getPaymentOptions', () => {
  it('offers cash on delivery when enabled', () => {
    const options = getPaymentOptions(settings, {
      cod_enabled: true,
      manual_payment_available: false,
      payment_page_enabled: false,
    })
    expect(options.map((option) => option.method)).toEqual(['COD'])
  })

  it('offers manual payment only when checkout flags allow it', () => {
    const options = getPaymentOptions(
      { cash_on_delivery_enabled: false },
      {
        cod_enabled: false,
        manual_payment_available: true,
        payment_page_enabled: true,
      },
    )
    expect(options.map((option) => option.method)).toEqual(['MANUAL'])

    expect(
      getPaymentOptions(
        { cash_on_delivery_enabled: false },
        {
          cod_enabled: false,
          manual_payment_available: false,
          payment_page_enabled: true,
        },
      ),
    ).toEqual([])
  })
})

describe('calculateSubtotal', () => {
  it('sums line totals with whole-dinar prices', () => {
    expect(
      calculateSubtotal([
        { price: 2500, quantity: 2 },
        { price: 1000, quantity: 1 },
      ]),
    ).toBe(6000)
  })

  it('ignores invalid negative quantities and prices', () => {
    expect(
      calculateSubtotal([
        { price: -2500, quantity: 2 },
        { price: 1000, quantity: -3 },
        { price: 499.6, quantity: 1 },
      ]),
    ).toBe(500)
  })
})
