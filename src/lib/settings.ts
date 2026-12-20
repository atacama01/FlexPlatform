import { supabase } from './supabase'
import type { CheckoutFlags, PublicPaymentPage } from '../types/domain'

export async function fetchCheckoutFlags(storeId: string): Promise<CheckoutFlags> {
  const { data, error } = await supabase.rpc('get_checkout_flags', { p_store_id: storeId })
  if (error) throw new Error(error.message)
  return data as CheckoutFlags
}

export async function fetchPublicPaymentPage(
  storeSlug: string,
  slug: string,
): Promise<PublicPaymentPage | null> {
  const { data, error } = await supabase.rpc('get_public_payment_page', {
    p_store_slug: storeSlug,
    p_slug: slug,
  })
  if (error) throw new Error(error.message)
  if (!data || data.ok !== true) return null
  return {
    storeSlug: data.storeSlug as string | undefined,
    store: data.store,
    methods: Array.isArray(data.methods) ? data.methods : [],
  }
}
