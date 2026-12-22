export interface PriceTier {
  quantity: number
  total_dzd: number
}

export const MAX_PRICE_TIERS = 3

export function normalizePriceTiers(value: unknown): PriceTier[] {
  if (!Array.isArray(value)) return []
  const tiers: PriceTier[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const q = (item as Record<string, unknown>).quantity
    const t = (item as Record<string, unknown>).total_dzd
    if (!Number.isInteger(q) || !Number.isInteger(t)) continue
    const quantity = q as number
    const total_dzd = t as number
    if (quantity < 2 || quantity > 99) continue
    if (total_dzd < 1 || total_dzd > 1000000) continue
    tiers.push({ quantity, total_dzd })
  }
  tiers.sort((a, b) => a.quantity - b.quantity)
  // de-dupe by quantity
  return tiers.filter((tier, index) => tiers.findIndex((t) => t.quantity === tier.quantity) === index)
    .slice(0, MAX_PRICE_TIERS)
}

interface PriceTierValidationMessages {
  maxOffers?: string
  invalidQuantity?: string
  invalidPrice?: string
  duplicateQuantity?: string
  tooExpensive?: (quantity: number, total: number) => string
}

export function validatePriceTiers(
  basePriceDzd: number,
  tiers: PriceTier[],
  messages: PriceTierValidationMessages = {},
): string | null {
  if (tiers.length > MAX_PRICE_TIERS) {
    return messages.maxOffers ?? `A product can have at most ${MAX_PRICE_TIERS} price offers.`
  }
  const seen = new Set<number>()
  for (const tier of tiers) {
    if (!Number.isInteger(tier.quantity) || tier.quantity < 2 || tier.quantity > 99) {
      return messages.invalidQuantity ?? 'Each offer quantity must be a whole number between 2 and 99.'
    }
    if (!Number.isInteger(tier.total_dzd) || tier.total_dzd < 1 || tier.total_dzd > 1000000) {
      return messages.invalidPrice ?? 'Each offer price must be a whole number between 1 and 1,000,000 DZD.'
    }
    if (seen.has(tier.quantity)) return messages.duplicateQuantity ?? 'Offer quantities must be unique.'
    seen.add(tier.quantity)
    if (basePriceDzd > 0 && tier.total_dzd >= basePriceDzd * tier.quantity) {
      const total = basePriceDzd * tier.quantity
      return messages.tooExpensive?.(tier.quantity, total) ?? `The ${tier.quantity}-unit offer must cost less than ${total} DZD.`
    }
  }
  return null
}

export function getPriceTier(
  product: { price_tiers?: unknown },
  tierQuantity: number | null | undefined,
): PriceTier | null {
  if (!tierQuantity || tierQuantity <= 1) return null
  return normalizePriceTiers(product.price_tiers).find((tier) => tier.quantity === tierQuantity) ?? null
}

export function isMissingTierSelection(
  product: { price_tiers?: unknown },
  tierQuantity: number | null | undefined,
): boolean {
  if (!tierQuantity || tierQuantity <= 1) return false
  return getPriceTier(product, tierQuantity) === null
}

export function cartLineUnitTotal(
  product: { price_dzd: number; price_tiers?: unknown },
  quantity: number,
  tierQuantity?: number | null,
): number {
  const tier = getPriceTier(product, tierQuantity)
  if (tier && quantity === tier.quantity) return tier.total_dzd
  return Math.max(0, Math.round(product.price_dzd)) * Math.max(0, Math.round(quantity))
}

export function cartLineUnits(quantity: number): number {
  return Math.max(0, Math.round(quantity))
}

export function formatTierSavings(basePriceDzd: number, tier: PriceTier): number {
  const base = basePriceDzd * tier.quantity
  if (base <= 0) return 0
  return Math.round(((base - tier.total_dzd) / base) * 100)
}

export function tierPerUnit(tier: PriceTier): number {
  return Math.round(tier.total_dzd / tier.quantity)
}

export function makeCartLineKey(productId: string, tierQuantity?: number | null): string {
  return `${productId}::${tierQuantity && tierQuantity > 1 ? tierQuantity : 'base'}`
}

export function parseCartLineKey(key: string): { productId: string; tierQuantity: number | null } {
  const [productId, tierPart] = key.split('::')
  if (!productId) return { productId: key, tierQuantity: null }
  if (!tierPart || tierPart === 'base') return { productId, tierQuantity: null }
  const n = Number(tierPart)
  return { productId, tierQuantity: Number.isInteger(n) && n >= 2 ? n : null }
}
