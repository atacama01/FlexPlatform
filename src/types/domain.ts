export type OrderStatus =
  | 'NEW'
  | 'CONFIRMED'
  | 'PROCESSING'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CANCELLED'

export type DeliveryMethod = 'HOME' | 'PICKUP'
export type PaymentMethod = 'COD' | 'MANUAL'

export interface Category {
  id: string
  store_id: string
  name: string
  slug: string
  created_at: string
}

export interface PriceTier {
  quantity: number
  total_dzd: number
}

export interface Product {
  id: string
  store_id: string
  name: string
  description: string
  price_dzd: number
  old_price_dzd: number | null
  image_url: string | null
  image_urls: string[] | null
  landing_image_url: string | null
  category_id: string | null
  stock_quantity: number
  is_active: boolean
  price_tiers?: PriceTier[] | null
  created_at: string
  updated_at: string
}

export type CustomDomainState =
  | 'pending_dns'
  | 'active'
  | 'error'
  | 'cleanup_failed'

export interface CustomDomain {
  hostname: string
  status: CustomDomainState
  txtName: string | null
  txtValue: string | null
  lastError: string | null
  attachedAt: string | null
  activatedAt: string | null
  cleanupFailedAt: string | null
}

export type PlanKey = 'free' | 'starter' | 'pro'
export type StoreStatus = 'active' | 'suspended'

export interface StorePlanLimits {
  max_products: number
  max_orders_per_month: number
  max_images: number
  max_categories: number
  customer_emails_enabled: boolean
}

export interface Store {
  id: string
  slug: string
  name: string
  plan: PlanKey
  status: StoreStatus
  accent_color: string
  remove_branding: boolean
  max_products: number
  max_orders_per_month: number
  max_images: number
  max_categories: number
  customer_emails_enabled: boolean
  theme_primary_color: string
  theme_secondary_color: string
  theme_accent_color: string
  mascot_enabled: boolean
  mascot_pack: string
  font_family: string
  font_scope: string
  custom_domain?: string | null
}

export interface StoreSettings {
  id: string
  store_id: string
  store_name: string
  store_description: string
  logo_url: string | null
  contact_phone: string | null
  contact_email: string | null
  notification_email: string | null
  currency: string
  is_open: boolean
  closed_message: string
  home_delivery_enabled: boolean
  pickup_point_enabled: boolean
  pickup_point_info: string | null
  cash_on_delivery_enabled: boolean
  payment_page_enabled: boolean
  payment_slug: string
  created_at: string
  updated_at: string
}

export interface ShippingRate {
  store_id: string
  wilaya_code: number
  wilaya_name: string
  home_fee_dzd: number | null
  pickup_fee_dzd: number | null
  created_at: string
  updated_at: string
}

export interface PaymentMethodRecord {
  id: string
  store_id: string
  label: string
  holder_name: string
  bank_name: string | null
  account_number: string
  instructions: string | null
  is_enabled: boolean
  created_at: string
  updated_at: string
}

export interface OrderItem {
  id: string
  order_id: string
  product_id: string | null
  product_name: string
  unit_price_dzd: number
  quantity: number
  line_total_dzd: number
  offer_quantity?: number | null
  offer_total_dzd?: number | null
  created_at: string
}

export interface Order {
  id: string
  store_id: string
  order_number: string
  idempotency_key: string
  customer_name: string
  customer_phone: string
  customer_email: string | null
  wilaya_code: number
  wilaya_name: string
  commune: string
  delivery_address: string
  delivery_method: DeliveryMethod
  pickup_point_info: string | null
  notes: string | null
  payment_method: PaymentMethod
  subtotal_dzd: number
  shipping_fee_dzd: number
  total_dzd: number
  status: OrderStatus
  internal_notes: string
  stock_restored: boolean
  created_at: string
  updated_at: string
}

export interface CartLine {
  productId: string
  quantity: number
  tierQuantity?: number | null
}

export interface CartItemView {
  product: Product
  quantity: number
  tierQuantity?: number | null
  lineTotal: number
}

export interface PublicPaymentMethod {
  label: string
  holder_name: string
  bank_name: string | null
  account_number: string
  instructions: string | null
}

export interface PublicPaymentPage {
  storeSlug?: string
  store: {
    name: string
    description: string
    logo_url: string | null
    contact_phone: string | null
    contact_email: string | null
  }
  methods: PublicPaymentMethod[]
}

export interface CheckoutFlags {
  cod_enabled: boolean
  manual_payment_available: boolean
  payment_page_enabled: boolean
}

export interface OrderReceiptItem {
  productName: string
  unitPriceDzd: number
  quantity: number
  lineTotalDzd: number
  offerQuantity?: number | null
  offerTotalDzd?: number | null
}

export interface OrderReceipt {
  id: string
  orderNumber: string
  customerName: string
  customerPhone: string
  customerEmail: string | null
  wilayaCode: number
  wilayaName: string
  commune: string
  deliveryAddress: string
  deliveryMethod: DeliveryMethod
  pickupPointInfo: string | null
  notes: string | null
  paymentMethod: PaymentMethod
  subtotalDzd: number
  shippingFeeDzd: number
  totalDzd: number
  status: OrderStatus
  createdAt: string
  items: OrderReceiptItem[]
}

export interface ApiErrorBody {
  error: {
    code: string
    message: string
    fields?: Record<string, string>
  }
}
