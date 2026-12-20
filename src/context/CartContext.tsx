import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { CartLine } from '../types/domain'

const DEFAULT_STORAGE_KEY = 'flexstore_cart_v2'
const LEGACY_STORAGE_KEY = 'flexstore_cart_v1'
const MAX_QUANTITY = 99

interface CartContextValue {
  lines: CartLine[]
  itemCount: number
  addItem: (productId: string, quantity?: number, maxQuantity?: number, tierQuantity?: number | null) => void
  updateQuantity: (productId: string, quantity: number, maxQuantity?: number, tierQuantity?: number | null) => void
  removeItem: (productId: string, tierQuantity?: number | null) => void
  clearCart: () => void
}

const CartContext = createContext<CartContextValue | null>(null)

function lineKey(productId: string, tierQuantity?: number | null): string {
  return `${productId}::${tierQuantity && tierQuantity > 1 ? tierQuantity : 'base'}`
}

function normalizeLine(entry: unknown): CartLine | null {
  if (!entry || typeof entry !== 'object') return null
  const record = entry as Record<string, unknown>
  if (typeof record.productId !== 'string') return null
  if (typeof record.quantity !== 'number' || !Number.isInteger(record.quantity) || record.quantity <= 0) return null
  const rawTier = record.tierQuantity
  const tierQuantity = typeof rawTier === 'number' && Number.isInteger(rawTier) && rawTier >= 2 ? rawTier : null
  const quantity = tierQuantity
    ? tierQuantity
    : Math.min(MAX_QUANTITY, Math.max(1, record.quantity))
  return { productId: record.productId, quantity, tierQuantity }
}

function readStoredCart(storageKey: string): CartLine[] {
  try {
    const raw = window.localStorage.getItem(storageKey) ?? (storageKey === DEFAULT_STORAGE_KEY
      ? window.localStorage.getItem(LEGACY_STORAGE_KEY)
      : null)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const byKey = new Map<string, CartLine>()
    for (const entry of parsed) {
      const line = normalizeLine(entry)
      if (!line) continue
      const key = lineKey(line.productId, line.tierQuantity)
      const existing = byKey.get(key)
      if (!existing) {
        byKey.set(key, line)
        continue
      }
      // Merge legacy/base duplicates; tier lines stay as one bundle.
      if (line.tierQuantity) {
        byKey.set(key, line)
      } else {
        byKey.set(key, {
          ...existing,
          quantity: Math.min(MAX_QUANTITY, existing.quantity + line.quantity),
        })
      }
    }
    return Array.from(byKey.values())
  } catch {
    return []
  }
}

export function CartProvider({ children, storageKey = DEFAULT_STORAGE_KEY }: { children: ReactNode; storageKey?: string }) {
  const [lines, setLines] = useState<CartLine[]>(() => readStoredCart(storageKey))

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(lines))
    } catch {
      // Storage can be unavailable in private browsing; the cart still works
      // for the current session.
    }
  }, [lines, storageKey])

  // Switching stores must never mix carts.
  useEffect(() => {
    setLines(readStoredCart(storageKey))
  }, [storageKey])

  const addItem = useCallback(
    (productId: string, quantity = 1, maxQuantity = MAX_QUANTITY, tierQuantity: number | null = null) => {
      const safeTier = typeof tierQuantity === 'number' && Number.isInteger(tierQuantity) && tierQuantity >= 2 ? tierQuantity : null
      if (safeTier) {
        // Offer lines are one bundle per cart line.
        setLines((current) => {
          const key = lineKey(productId, safeTier)
          if (current.some((line) => lineKey(line.productId, line.tierQuantity) === key)) return current
          return [...current, { productId, quantity: safeTier, tierQuantity: safeTier }]
        })
        return
      }

      const safeMax = Math.max(1, Math.min(MAX_QUANTITY, maxQuantity))
      const safeQuantity = Math.max(1, Math.min(safeMax, Math.floor(quantity)))
      setLines((current) => {
        const key = lineKey(productId, null)
        const existing = current.find((line) => lineKey(line.productId, line.tierQuantity) === key)
        if (!existing) {
          return [...current, { productId, quantity: safeQuantity, tierQuantity: null }]
        }
        return current.map((line) =>
          lineKey(line.productId, line.tierQuantity) === key
            ? { ...line, quantity: Math.min(safeMax, line.quantity + safeQuantity) }
            : line,
        )
      })
    },
    [],
  )

  const updateQuantity = useCallback(
    (productId: string, quantity: number, maxQuantity = MAX_QUANTITY, tierQuantity: number | null = null) => {
      const safeTier = typeof tierQuantity === 'number' && Number.isInteger(tierQuantity) && tierQuantity >= 2 ? tierQuantity : null
      if (safeTier) {
        // Offer quantity is fixed to the bundle size.
        setLines((current) =>
          current.map((line) =>
            lineKey(line.productId, line.tierQuantity) === lineKey(productId, safeTier)
              ? { ...line, quantity: safeTier, tierQuantity: safeTier }
              : line,
          ),
        )
        return
      }
      const safeMax = Math.max(1, Math.min(MAX_QUANTITY, maxQuantity))
      const safeQuantity = Math.max(1, Math.min(safeMax, Math.floor(quantity)))
      setLines((current) =>
        current.map((line) =>
          lineKey(line.productId, line.tierQuantity) === lineKey(productId, null)
            ? { ...line, quantity: safeQuantity, tierQuantity: null }
            : line,
        ),
      )
    },
    [],
  )

  const removeItem = useCallback((productId: string, tierQuantity: number | null = null) => {
    const key = lineKey(productId, tierQuantity)
    setLines((current) => current.filter((line) => lineKey(line.productId, line.tierQuantity) !== key))
  }, [])

  const clearCart = useCallback(() => setLines([]), [])

  const itemCount = useMemo(
    () => lines.reduce((sum, line) => sum + line.quantity, 0),
    [lines],
  )

  const value = useMemo(
    () => ({
      lines,
      itemCount,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
    }),
    [lines, itemCount, addItem, updateQuantity, removeItem, clearCart],
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext)
  if (!context) throw new Error('useCart must be used inside CartProvider')
  return context
}
