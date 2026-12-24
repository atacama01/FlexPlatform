import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  ClipboardListIcon,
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
import { LanguageToggle } from '../components/ui/LanguageToggle'
import { ThemeToggle } from '../components/ui/ThemeToggle'
import { useStoreLanguage, type TranslationKey } from '../context/StoreLanguageContext'
import {
  StoreSettingsProvider,
  useStoreSettingsContext,
} from '../context/StoreSettingsContext'
import { useAuth } from '../context/AuthContext'
import { useApplyStoreTheme } from '../hooks/useApplyStoreTheme'
import { brandName } from '../config/brand'
import { cn } from '../lib/utils'
import '../styles/admin.css'

const navigation = [
  { to: '/admin', label: 'adminOverview' as TranslationKey, icon: LayoutDashboardIcon, end: true },
  { to: '/admin/orders', label: 'adminOrders' as TranslationKey, icon: ClipboardListIcon },
  { to: '/admin/products', label: 'adminProducts' as TranslationKey, icon: PackageIcon },
  { to: '/admin/categories', label: 'adminCategories' as TranslationKey, icon: TagIcon },
  { to: '/admin/customization', label: 'adminCustomization' as TranslationKey, icon: ImageIcon },
  { to: '/admin/shipping', label: 'adminShipping' as TranslationKey, icon: TruckIcon },
  { to: '/admin/plan', label: 'adminPlan' as TranslationKey, icon: SparklesIcon },
  { to: '/admin/settings', label: 'adminSettings' as TranslationKey, icon: SettingsIcon },
]

function AdminLayoutContent() {
  const { settings, store, storeId, storeSlug } = useStoreSettingsContext()
  const { isArabic, t } = useStoreLanguage()
  // The dashboard uses the same seller palette as the storefront, adapted to
  // the active light/dark theme, so upgrade/branding surfaces stay readable.
  useApplyStoreTheme(store)
  const { user, profile, signOut, isSuperAdmin } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const storeName = settings?.store_name || brandName
  const sellerName = profile?.full_name || user?.email || t('adminSeller')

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
        {t(item.label)}
      </NavLink>
    )
  }

  return (
    <div className="admin-shell min-h-screen bg-frost/30 text-navy" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="admin-aura" aria-hidden="true">
        <div className="admin-grid" />
      </div>
      <div className="admin-shell-content flex min-h-screen w-full">
        <aside className="admin-chrome sticky top-0 hidden h-screen w-64 shrink-0 flex-col overflow-x-hidden border-e border-edge bg-paper backdrop-blur-xl lg:flex">
          <div className="flex h-16 items-center gap-2.5 border-b border-edge px-5">
            <StoreLogo name={storeName} logoUrl={settings?.logo_url} size="sm" fallback="platform" />
            <div className="min-w-0">
              <p className="truncate font-display text-[1.02rem] font-semibold leading-tight text-navy">
                {storeName}
              </p>
              <p className="text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-steel">
                {t('adminDashboard')}
              </p>
            </div>
          </div>

          <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label={t('adminDashboard')}>
            {navigation.map((item) => navLink(item))}
            {isSuperAdmin && navLink({ to: '/admin/platform', label: 'adminPlatform' as TranslationKey, icon: StoreIcon })}
          </nav>

          <div className="border-t border-edge p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-2 rounded-lg px-1">
              <span className="min-w-0 text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-steel">
                {t('adminAppearance')}
              </span>
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <Link
                  to="/admin/plan"
                  className="admin-upgrade-chip inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-brand/20 bg-brand/5 px-2.5 text-[0.68rem] font-semibold text-brand transition-colors hover:bg-brand/10"
                  aria-label={t('adminPlan')}
                  title={t('adminPlan')}
                >
                  <SparklesIcon className="h-3.5 w-3.5 shrink-0" />
                  {t('adminUpgrade')}
                </Link>
                <LanguageToggle className="h-8 shrink-0 whitespace-nowrap" />
                <ThemeToggle className="h-8 w-8 shrink-0" />
              </div>
            </div>
            <Link
              to={storeSlug === 'flex-store' ? '/' : `/s/${storeSlug}`}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-steel hover:bg-frost/60 hover:text-navy"
            >
              <ExternalLinkIcon className="h-4 w-4" />
              {t('adminViewStorefront')}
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
                {t('adminSignOut')}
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
                  {t('adminDashboard')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Link
                to="/admin/plan"
                className="admin-upgrade-chip inline-flex h-9 w-9 items-center justify-center rounded-full border border-brand/20 bg-brand/5 text-brand transition-colors hover:bg-brand/10"
                aria-label={t('adminPlan')}
                title={t('adminPlan')}
              >
                <SparklesIcon className="h-4 w-4" />
              </Link>
              <LanguageToggle className="h-9" />
              <ThemeToggle className="h-9 w-9" />
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-lg border border-edge p-2 text-steel"
                aria-label={t('adminOpenMenu')}
                aria-expanded={mobileOpen}
              >
                <MenuIcon className="h-5 w-5" />
              </button>
            </div>
          </header>

          <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
            {storeId ? (
              <AdminReveal key={location.pathname}>
                <Outlet />
              </AdminReveal>
            ) : (
              <div className="flex min-h-[40vh] items-center justify-center text-sm text-steel">
                {t('adminCheckingSession')}
              </div>
            )}
          </main>
        </div>
      </div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" dir={isArabic ? 'rtl' : 'ltr'}>
          <button
            type="button"
            className="absolute inset-0 bg-black/50"
            aria-label={t('adminCloseMenu')}
            onClick={() => setMobileOpen(false)}
          />
          <div className="admin-chrome admin-drawer absolute inset-y-0 flex w-[17.5rem] max-w-[86vw] flex-col bg-paper shadow-2xl backdrop-blur-xl ltr:left-0 rtl:right-0">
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
                aria-label={t('adminCloseMenuShort')}
              >
                <XIcon className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label={t('adminDashboard')}>
              {navigation.map((item) => navLink(item, () => setMobileOpen(false)))}
              {isSuperAdmin && navLink({ to: '/admin/platform', label: 'adminPlatform' as TranslationKey, icon: StoreIcon }, () => setMobileOpen(false))}
            </nav>
            <div className="admin-identity border-t border-edge p-4">
              <p className="truncate text-xs font-semibold text-navy">
                {sellerName}
              </p>
              <p className="truncate text-[0.68rem] text-steel">{user?.email}</p>
              <div className="mt-3 flex flex-col gap-2">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 rounded-lg bg-frost/30 px-2 py-1.5">
                  <span className="min-w-0 text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-steel">
                    {t('adminAppearance')}
                  </span>
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <LanguageToggle className="h-8 shrink-0 whitespace-nowrap" />
                    <ThemeToggle className="h-8 w-8 shrink-0" />
                  </div>
                </div>
                <Link
                  to={storeSlug === 'flex-store' ? '/' : `/s/${storeSlug}`}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-steel hover:text-navy"
                >
                  <ExternalLinkIcon className="h-3.5 w-3.5" />
                  {t('adminViewStorefront')}
                </Link>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-steel hover:text-danger"
                >
                  <LogOutIcon className="h-3.5 w-3.5" />
                  {t('adminSignOut')}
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
