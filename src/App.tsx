import { useEffect } from 'react'
import {
  BrowserRouter,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { ToastProvider } from './context/ToastContext'
import { AdminLayout } from './layouts/AdminLayout'
import { StoreLayout } from './layouts/StoreLayout'
import { isSupabaseConfigured } from './lib/supabase'
import { CategoriesPage } from './pages/admin/CategoriesPage'
import { LoginPage } from './pages/admin/LoginPage'
import { OrderDetailPage } from './pages/admin/OrderDetailPage'
import { OrdersPage } from './pages/admin/OrdersPage'
import { OverviewPage } from './pages/admin/OverviewPage'
import { PaymentsPage } from './pages/admin/PaymentsPage'
import { PlanPage } from './pages/admin/PlanPage'
import { PlatformPage } from './pages/admin/PlatformPage'
import { ProductEditorPage } from './pages/admin/ProductEditorPage'
import { ProductsPage } from './pages/admin/ProductsPage'
import { SellerRoute } from './pages/admin/SellerRoute'
import { SettingsPage } from './pages/admin/SettingsPage'
import { ShippingPage } from './pages/admin/ShippingPage'
import { SetupPage } from './pages/SetupPage'
import { CartPage } from './pages/store/CartPage'
import { CheckoutPage } from './pages/store/CheckoutPage'
import { HomePage } from './pages/store/HomePage'
import { NotFoundPage } from './pages/store/NotFoundPage'
import { OrderSuccessPage } from './pages/store/OrderSuccessPage'
import { PaymentPage } from './pages/store/PaymentPage'
import { ProductPage } from './pages/store/ProductPage'

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

export default function App() {
  if (!isSupabaseConfigured) return <SetupPage />

  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <ScrollToTop />
          <Routes>
            {/* Per-seller storefronts. */}
            <Route path="/s/:storeSlug" element={<StoreLayout />}>
              <Route index element={<HomePage />} />
              <Route path="product/:productId" element={<ProductPage />} />
              <Route path="cart" element={<CartPage />} />
              <Route path="checkout" element={<CheckoutPage />} />
              <Route path="order-success" element={<OrderSuccessPage />} />
              <Route path="pay/:slug" element={<PaymentPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>

            {/* Default/original Flex Store (backward compatible). */}
            <Route element={<StoreLayout />}>
              <Route index element={<HomePage />} />
              <Route path="product/:productId" element={<ProductPage />} />
              <Route path="cart" element={<CartPage />} />
              <Route path="checkout" element={<CheckoutPage />} />
              <Route path="order-success" element={<OrderSuccessPage />} />
              <Route path="pay/:slug" element={<PaymentPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>

            <Route path="/admin/login" element={<LoginPage />} />
            <Route path="/admin" element={<SellerRoute />}>
              <Route element={<AdminLayout />}>
                <Route index element={<OverviewPage />} />
                <Route path="orders" element={<OrdersPage />} />
                <Route path="orders/:orderId" element={<OrderDetailPage />} />
                <Route path="products" element={<ProductsPage />} />
                <Route path="products/new" element={<ProductEditorPage />} />
                <Route path="products/:productId" element={<ProductEditorPage />} />
                <Route path="categories" element={<CategoriesPage />} />
                <Route path="shipping" element={<ShippingPage />} />
                <Route path="payments" element={<PaymentsPage />} />
                <Route path="plan" element={<PlanPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="platform" element={<PlatformPage />} />
              </Route>
            </Route>
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
