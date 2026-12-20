import { supabase } from './supabase'

export interface StoreUsage {
  activeProducts: number
  categories: number
  images: number
  ordersThisMonth: number
}

function monthStartIso(): string {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
}

export async function fetchStoreUsage(storeId: string): Promise<StoreUsage> {
  const [productsResult, categoriesResult, ordersResult] = await Promise.all([
    supabase
      .from('products')
      .select('is_active, image_url, image_urls, landing_image_url')
      .eq('store_id', storeId),
    supabase.from('categories').select('id', { count: 'exact', head: true }).eq('store_id', storeId),
    supabase
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('store_id', storeId)
      .gte('created_at', monthStartIso()),
  ])

  if (productsResult.error) throw new Error(productsResult.error.message)
  if (categoriesResult.error) throw new Error(categoriesResult.error.message)
  if (ordersResult.error) throw new Error(ordersResult.error.message)

  const products = productsResult.data || []
  return {
    activeProducts: products.filter((product) => product.is_active).length,
    categories: categoriesResult.count ?? 0,
    images: products.reduce((total, product) => {
      const gallery = Array.isArray(product.image_urls)
        ? product.image_urls.filter((url): url is string => typeof url === 'string' && url.trim() !== '')
        : []
      const main = gallery.length > 0 ? gallery : product.image_url ? [product.image_url] : []
      return total + new Set([...main, ...(product.landing_image_url ? [product.landing_image_url] : [])]).size
    }, 0),
    ordersThisMonth: ordersResult.count ?? 0,
  }
}

