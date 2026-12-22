import type { PlanKey } from '../types/domain'

export interface PlanConfig {
  key: PlanKey
  name: string
  /** Monthly price in Algerian dinars. */
  priceDzd: number
  priceLabel: string
  maxProducts: number
  maxOrdersPerMonth: number
  maxImages: number
  maxCategories: number
  customerEmails: boolean
  customDomain: boolean
  showBranding: boolean
}

export const PLANS: PlanConfig[] = [
  {
    key: 'free',
    name: 'Free',
    priceDzd: 0,
    priceLabel: '0 DA / month',
    maxProducts: 10,
    maxOrdersPerMonth: 30,
    maxImages: 20,
    maxCategories: 5,
    customerEmails: false,
    customDomain: false,
    showBranding: true,
  },
  {
    key: 'starter',
    name: 'Starter',
    priceDzd: 1000,
    priceLabel: '1,000 DA / month',
    maxProducts: 20,
    maxOrdersPerMonth: 100,
    maxImages: 40,
    maxCategories: 10,
    customerEmails: false,
    customDomain: true,
    showBranding: true,
  },
  {
    key: 'pro',
    name: 'Pro',
    priceDzd: 1900,
    priceLabel: '1,900 DA / month',
    maxProducts: 60,
    maxOrdersPerMonth: 400,
    maxImages: 120,
    maxCategories: 30,
    customerEmails: true,
    customDomain: true,
    showBranding: false,
  },
]

export function getPlan(key: PlanKey): PlanConfig {
  return PLANS.find((plan) => plan.key === key) ?? PLANS[0]
}
