import { describe, expect, it } from 'vitest'
import { getPlan, PLANS } from './plans'

describe('plan configuration', () => {
  it('prices Starter at 1000 DA per month (not 100)', () => {
    const starter = getPlan('starter')
    expect(starter.priceDzd).toBe(1000)
    expect(starter.priceLabel).toBe('1,000 DA / month')
  })

  it('keeps the agreed free-tier-first limits', () => {
    expect(getPlan('free')).toMatchObject({
      priceDzd: 0,
      maxProducts: 10,
      maxOrdersPerMonth: 30,
      maxImages: 20,
      maxCategories: 5,
      customerEmails: false,
      customDomain: false,
      showBranding: true,
    })
    expect(getPlan('starter')).toMatchObject({
      priceDzd: 1000,
      maxProducts: 20,
      maxOrdersPerMonth: 100,
      maxImages: 40,
      maxCategories: 10,
      customerEmails: false,
      customDomain: true,
      showBranding: true,
    })
    expect(getPlan('pro')).toMatchObject({
      priceDzd: 1900,
      maxProducts: 60,
      maxOrdersPerMonth: 400,
      maxImages: 120,
      maxCategories: 30,
      customerEmails: true,
      customDomain: true,
      showBranding: false,
    })
  })

  it('has exactly three MVP plans in order', () => {
    expect(PLANS.map((plan) => plan.key)).toEqual(['free', 'starter', 'pro'])
  })
})
