export interface Env {
  SUPABASE_URL?: string
  SUPABASE_SERVICE_ROLE_KEY?: string
  RESEND_API_KEY?: string
  EMAIL_FROM?: string
  SITE_URL?: string
  IP_HASH_SALT?: string
  CLOUDFLARE_API_TOKEN?: string
  CLOUDFLARE_ACCOUNT_ID?: string
  CLOUDFLARE_PAGES_PROJECT?: string
  CLOUDFLARE_PAGES_HOST?: string
  CLOUDFLARE_API_BASE?: string
  BRAND_NAME?: string
  DEPLOYMENT_TARGET?: string
  CUSTOM_DOMAIN_MANAGEMENT_ENABLED?: string
  /** Local-only safeguard: block platform/admin write endpoints when true. */
  LOCAL_READ_ONLY?: string
}

export interface RpcOrderItem {
  product_name: string
  unit_price_dzd: number
  quantity: number
  line_total_dzd: number
  offer_quantity?: number | null
  offer_total_dzd?: number | null
}

export interface RpcOrder {
  id: string
  store_id: string
  order_number: string
  customer_name: string
  customer_phone: string
  customer_email: string | null
  wilaya_code: number
  wilaya_name: string
  commune: string
  delivery_address: string
  delivery_method: 'HOME' | 'PICKUP'
  pickup_point_info: string | null
  notes: string | null
  payment_method: 'COD' | 'MANUAL'
  subtotal_dzd: number
  shipping_fee_dzd: number
  total_dzd: number
  status: string
  created_at: string
  items: RpcOrderItem[]
}

export interface RpcResultStore {
  id: string
  slug: string
  name: string
  contact_email?: string | null
  customer_emails_enabled: boolean
}

export interface RpcResult {
  ok: boolean
  code?: string
  message?: string
  order?: RpcOrder | null
  store?: RpcResultStore | null
}
