import { lazy, Suspense, useEffect } from 'react'
import {
  BrowserRouter,
  Outlet,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { ToastProvider } from './context/ToastContext'
import { Spinner } from './components/ui/Spinner'
import { StoreLayout } from './layouts/StoreLayout'
import { StoreLanguageProvider } from './context/StoreLanguageContext'
import { isCustomStoreHost, platformOrigin } from './lib/customDomain'
import { isSupabaseConfigured } from './lib/supabase'
import { SetupPage } from './pages/SetupPage'
import { CartPage } from './pages/store/CartPage'
import { CheckoutPage } from './pages/store/CheckoutPage'
import { HomePage } from './pages/store/HomePage'
import { NotFoundPage } from './pages/store/NotFoundPage'
import { OrderSuccessPage } from './pages/store/OrderSuccessPage'
import { ProductPage } from './pages/store/ProductPage'

// Storefront stays in the initial bundle. Seller dashboard code (including
// its motion library) is split out so shoppers never download it.
const AdminLayout = lazy(() =>
  import('./layouts/AdminLayout').then((m) => ({ default: m.AdminLayout })),
)
const CategoriesPage = lazy(() =>
  import('./pages/admin/CategoriesPage').then((m) => ({ default: m.CategoriesPage })),
)
const CustomizationPage = lazy(() =>
  import('./pages/admin/CustomizationPage').then((m) => ({ default: m.CustomizationPage })),
)
const LoginPage = lazy(() =>
  import('./pages/admin/LoginPage').then((m) => ({ default: m.LoginPage })),
)
const OrderDetailPage = lazy(() =>
  import('./pages/admin/OrderDetailPage').then((m) => ({ default: m.OrderDetailPage })),
)
const OrdersPage = lazy(() =>
  import('./pages/admin/OrdersPage').then((m) => ({ default: m.OrdersPage })),
)
const OverviewPage = lazy(() =>
  import('./pages/admin/OverviewPage').then((m) => ({ default: m.OverviewPage })),
)
const PlanPage = lazy(() =>
  import('./pages/admin/PlanPage').then((m) => ({ default: m.PlanPage })),
)
const PlatformPage = lazy(() =>
  import('./pages/admin/PlatformPage').then((m) => ({ default: m.PlatformPage })),
)
const ProductEditorPage = lazy(() =>
  import('./pages/admin/ProductEditorPage').then((m) => ({ default: m.ProductEditorPage })),
)
const ProductsPage = lazy(() =>
  import('./pages/admin/ProductsPage').then((m) => ({ default: m.ProductsPage })),
)
const SellerRoute = lazy(() =>
  import('./pages/admin/SellerRoute').then((m) => ({ default: m.SellerRoute })),
)
const SettingsPage = lazy(() =>
  import('./pages/admin/SettingsPage').then((m) => ({ default: m.SettingsPage })),
)
const ShippingPage = lazy(() =>
  import('./pages/admin/ShippingPage').then((m) => ({ default: m.ShippingPage })),
)

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

function AdminDomainGate() {
  const { pathname, search } = useLocation()
  const customHost = isCustomStoreHost()
  const origin = platformOrigin()

  useEffect(() => {
    if (!customHost || !origin) return
    window.location.replace(`${origin}${pathname}${search}`)
  }, [customHost, origin, pathname, search])

  if (customHost) return <AdminFallback />
  return <Outlet />
}

function AdminFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-ice text-navy">
      <Spinner className="h-6 w-6" />
      <span className="sr-only">Loading dashboard</span>
    </div>
  )
}

export default function App() {
  if (!isSupabaseConfigured) return <SetupPage />

  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <ScrollToTop />
          <Suspense fallback={<AdminFallback />}>
            <Routes>
              {/* Seller dashboard always stays on the original platform domain. */}
              <Route
                path="/admin/*"
                element={
                  <StoreLanguageProvider>
                    <AdminDomainGate />
                  </StoreLanguageProvider>
                }
              >
                <Route path="login" element={<LoginPage />} />
                <Route element={<SellerRoute />}>
                  <Route element={<AdminLayout />}>
                    <Route index element={<OverviewPage />} />
                    <Route path="orders" element={<OrdersPage />} />
                    <Route path="orders/:orderId" element={<OrderDetailPage />} />
                    <Route path="products" element={<ProductsPage />} />
                    <Route path="products/new" element={<ProductEditorPage />} />
                    <Route path="products/:productId" element={<ProductEditorPage />} />
                    <Route path="categories" element={<CategoriesPage />} />
                    <Route path="customization" element={<CustomizationPage />} />
                    <Route path="shipping" element={<ShippingPage />} />
                    <Route path="plan" element={<PlanPage />} />
                    <Route path="settings" element={<SettingsPage />} />
                    <Route path="platform" element={<PlatformPage />} />
                  </Route>
                </Route>
              </Route>

              {/* Per-seller storefronts. */}
              <Route path="/s/:storeSlug" element={<StoreLayout />}>
                <Route index element={<HomePage />} />
                <Route path="product/:productId" element={<ProductPage />} />
                <Route path="cart" element={<CartPage />} />
                <Route path="checkout" element={<CheckoutPage />} />
                <Route path="order-success" element={<OrderSuccessPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>

              {/* Default/original Flex Store (backward compatible). */}
              <Route element={<StoreLayout />}>
                <Route index element={<HomePage />} />
                <Route path="product/:productId" element={<ProductPage />} />
                <Route path="cart" element={<CartPage />} />
                <Route path="checkout" element={<CheckoutPage />} />
                <Route path="order-success" element={<OrderSuccessPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Routes>
          </Suspense>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
