import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  ClipboardListIcon,
  CreditCardIcon,
  ExternalLinkIcon,
  ImageIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  MailIcon,
  MenuIcon,
  PackageIcon,
  SettingsIcon,
  SparklesIcon,
  StoreIcon,
  TagIcon,
  TruckIcon,
  XIcon,
} from '../components/ui/icons'
import {
  AdminMotionProvider,
  AdminReveal,
} from '../components/admin/AdminMotion'
import { StoreLogo } from '../components/brand/StoreLogo'
import { ThemeToggle } from '../components/ui/ThemeToggle'
import {
  StoreSettingsProvider,
  useStoreSettingsContext,
} from '../context/StoreSettingsContext'
import { useAuth } from '../context/AuthContext'
import { useApplyStoreTheme } from '../hooks/useApplyStoreTheme'
import { cn } from '../lib/utils'
import '../styles/admin.css'

const navigation = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboardIcon, end: true },
  { to: '/admin/orders', label: 'Orders', icon: ClipboardListIcon },
  { to: '/admin/products', label: 'Products', icon: PackageIcon },
  { to: '/admin/categories', label: 'Categories', icon: TagIcon },
  { to: '/admin/customization', label: 'Customization', icon: ImageIcon },
  { to: '/admin/shipping', label: 'Shipping', icon: TruckIcon },
  { to: '/admin/payments', label: 'Payments', icon: CreditCardIcon },
  { to: '/admin/plan', label: 'Plan & upgrade', icon: SparklesIcon },
  { to: '/admin/settings', label: 'Settings', icon: SettingsIcon },
]

function AdminLayoutContent() {
  const { settings, store, storeSlug } = useStoreSettingsContext()
  // The dashboard uses the same seller palette as the storefront, adapted to
  // the active light/dark theme, so upgrade/branding surfaces stay readable.
  useApplyStoreTheme(store)
  const { user, profile, signOut, isSuperAdmin } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const storeName = settings?.store_name || 'Flex Store'
  const sellerName = profile?.full_name || user?.email || 'Seller'

  // Admin dashboard is always LTR (sidebar left), even if storefront was in Arabic.
  useEffect(() => {
    const root = document.documentElement
    const prevDir = root.dir
    const prevLang = root.lang
    root.dir = 'ltr'
    root.lang = 'en'
    return () => {
      root.dir = prevDir
      root.lang = prevLang
    }
  }, [])

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!mobileOpen) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false)
    }
    document.addEventListener('keydown', close)
    return () => {
      document.body.style.overflow = previous
      document.removeEventListener('keydown', close)
    }
  }, [mobileOpen])

  const handleSignOut = async () => {
    await signOut()
    navigate('/admin/login', { replace: true })
  }

  const navLink = (
    item: (typeof navigation)[number],
    onNavigate?: () => void,
  ) => {
    const Icon = item.icon
    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end}
        onClick={onNavigate}
        className={({ isActive }) =>
          cn(
            'admin-nav-link flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
            isActive
              ? 'admin-nav-active bg-brand/10 text-brand'
              : 'text-steel hover:bg-frost/60 hover:text-navy',
          )
        }
      >
        <Icon className="h-[1.1rem] w-[1.1rem]" />
        {item.label}
      </NavLink>
    )
  }

  return (
    <div className="admin-shell min-h-screen bg-frost/30 text-navy" dir="ltr">
      <div className="admin-aura" aria-hidden="true">
        <div className="admin-grid" />
      </div>
      <div className="admin-shell-content flex min-h-screen w-full">
        <aside className="admin-chrome sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-edge bg-paper backdrop-blur-xl lg:flex">
          <div className="flex h-16 items-center gap-2.5 border-b border-edge px-5">
            <StoreLogo name={storeName} logoUrl={settings?.logo_url} size="sm" fallback="platform" />
            <div className="min-w-0">
              <p className="truncate font-display text-[1.02rem] font-semibold leading-tight text-navy">
                {storeName}
              </p>
              <p className="text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-steel">
                Seller dashboard
              </p>
            </div>
          </div>

          <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Dashboard">
            {navigation.map((item) => navLink(item))}
            {isSuperAdmin && navLink({ to: '/admin/platform', label: 'Platform', icon: StoreIcon })}
          </nav>

          <div className="border-t border-edge p-3">
            <div className="mb-2 flex items-center justify-between gap-2 rounded-lg px-1">
              <span className="text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-steel">
                Appearance
              </span>
              <div className="flex items-center gap-1.5">
                <Link
                  to="/admin/plan"
                  className="admin-upgrade-chip inline-flex h-8 items-center gap-1.5 rounded-full border border-brand/20 bg-brand/5 px-2.5 text-[0.68rem] font-semibold text-brand transition-colors hover:bg-brand/10"
                  aria-label="View plan and upgrades"
                  title="Plan & upgrade"
                >
                  <SparklesIcon className="h-3.5 w-3.5" />
                  Upgrade
                </Link>
                <ThemeToggle className="h-8 w-8" />
              </div>
            </div>
            <Link
              to={storeSlug === 'flex-store' ? '/' : `/s/${storeSlug}`}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-steel hover:bg-frost/60 hover:text-navy"
            >
              <ExternalLinkIcon className="h-4 w-4" />
              View storefront
            </Link>
            <div className="admin-identity mt-2 rounded-lg bg-frost/30 p-3">
              <p className="truncate text-xs font-semibold text-navy">
                {sellerName}
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[0.68rem] text-steel">
                <MailIcon className="h-3.5 w-3.5" />
                <span className="truncate">{user?.email}</span>
              </p>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-steel hover:text-danger"
              >
                <LogOutIcon className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <header className="admin-chrome sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-edge bg-paper/95 px-4 backdrop-blur-xl lg:hidden">
            <div className="flex min-w-0 items-center gap-2.5">
              <StoreLogo name={storeName} logoUrl={settings?.logo_url} size="sm" fallback="platform" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-navy">
                  {storeName}
                </p>
                <p className="text-[0.6rem] font-semibold uppercase tracking-[0.14em] text-steel">
                  Seller dashboard
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Link
                to="/admin/plan"
                className="admin-upgrade-chip inline-flex h-9 w-9 items-center justify-center rounded-full border border-brand/20 bg-brand/5 text-brand transition-colors hover:bg-brand/10"
                aria-label="Plan & upgrade"
                title="Plan & upgrade"
              >
                <SparklesIcon className="h-4 w-4" />
              </Link>
              <ThemeToggle className="h-9 w-9" />
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-lg border border-edge p-2 text-steel"
                aria-label="Open dashboard menu"
                aria-expanded={mobileOpen}
              >
                <MenuIcon className="h-5 w-5" />
              </button>
            </div>
          </header>

          <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
            <AdminReveal key={location.pathname}>
              <Outlet />
            </AdminReveal>
          </main>
        </div>
      </div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" dir="ltr">
          <button
            type="button"
            className="absolute inset-0 bg-black/50"
            aria-label="Close dashboard menu"
            onClick={() => setMobileOpen(false)}
          />
          <div className="admin-chrome admin-drawer absolute inset-y-0 left-0 flex w-[17.5rem] max-w-[86vw] flex-col bg-paper shadow-2xl backdrop-blur-xl">
            <div className="flex h-16 items-center justify-between border-b border-edge px-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <StoreLogo name={storeName} logoUrl={settings?.logo_url} size="sm" fallback="platform" />
                <p className="truncate font-display text-base font-semibold text-navy">
                  {storeName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-2 text-steel hover:bg-frost/60"
                aria-label="Close menu"
              >
                <XIcon className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Dashboard">
              {navigation.map((item) => navLink(item, () => setMobileOpen(false)))}
              {isSuperAdmin && navLink({ to: '/admin/platform', label: 'Platform', icon: StoreIcon }, () => setMobileOpen(false))}
            </nav>
            <div className="admin-identity border-t border-edge p-4">
              <p className="truncate text-xs font-semibold text-navy">
                {sellerName}
              </p>
              <p className="truncate text-[0.68rem] text-steel">{user?.email}</p>
              <div className="mt-3 flex flex-col gap-2">
                <div className="mb-1 flex items-center justify-between gap-2 rounded-lg bg-frost/30 px-2 py-1.5">
                  <span className="text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-steel">
                    Appearance
                  </span>
                  <ThemeToggle className="h-8 w-8" />
                </div>
                <Link
                  to={storeSlug === 'flex-store' ? '/' : `/s/${storeSlug}`}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-steel hover:text-navy"
                >
                  <ExternalLinkIcon className="h-3.5 w-3.5" />
                  View storefront
                </Link>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-steel hover:text-danger"
                >
                  <LogOutIcon className="h-3.5 w-3.5" />
                  Sign out
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export function AdminLayout() {
  const { profile } = useAuth()
  return (
    <StoreSettingsProvider storeId={profile?.store_id ?? null}>
      <AdminMotionProvider>
        <AdminLayoutContent />
      </AdminMotionProvider>
    </StoreSettingsProvider>
  )
}
