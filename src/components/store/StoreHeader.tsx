import { Link, NavLink } from 'react-router-dom'
import { useCart } from '../../context/CartContext'
import { useStorePath, useStoreSettingsContext } from '../../context/StoreSettingsContext'
import { cn } from '../../lib/utils'
import { StoreLogo } from '../brand/StoreLogo'
import { useStoreLanguage } from '../../context/StoreLanguageContext'
import { ThemeToggle } from '../ui/ThemeToggle'
import { ShoppingBagIcon } from '../ui/icons'

export function StoreHeader() {
  const { settings, store } = useStoreSettingsContext()
  const storePath = useStorePath()
  const { itemCount } = useCart()
  const { language, isArabic, toggleLanguage, t } = useStoreLanguage()
  const storeName = settings?.store_name || store?.name || t('store')

  return (
    <header className="sticky top-0 z-40 border-b border-edge/80 bg-ice/90 backdrop-blur-md">
      <div className="mx-auto flex h-[4.35rem] w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          to={storePath('/')}
          className="group flex min-w-0 items-center gap-2.5"
          aria-label={`${storeName} home`}
        >
          <StoreLogo
            name={storeName}
            logoUrl={settings?.logo_url}
            size="sm"
            className="transition-transform duration-200 group-hover:-rotate-2"
          />
          <span className="hidden truncate font-display text-[1.15rem] font-semibold tracking-tight text-navy min-[360px]:inline sm:text-xl">
            {storeName}
          </span>
          {settings && !settings.is_open && (
            <span className="hidden rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wide text-accent-deep sm:inline">
              {t('closed')}
            </span>
          )}
        </Link>

        <nav className="flex items-center gap-1 sm:gap-2" aria-label={t('shop')}>
          <ThemeToggle
            labels={{
              dark: t('switchToDarkMode'),
              light: t('switchToLightMode'),
            }}
          />
          <button
            type="button"
            onClick={toggleLanguage}
            className="inline-flex h-10 items-center rounded-full border border-edge bg-paper px-3 text-xs font-semibold text-navy transition-colors hover:border-brand/30 hover:bg-frost/40"
            aria-label={isArabic ? t('switchToEnglish') : t('switchToArabic')}
            title={isArabic ? t('switchToEnglish') : t('switchToArabic')}
          >
            {language === 'ar' ? 'EN' : 'عربي'}
          </button>
          <NavLink
            to={storePath('/')}
            end
            className={({ isActive }) =>
              cn(
                'hidden rounded-full px-4 py-2 text-sm font-medium transition-colors sm:inline-flex',
                isActive
                  ? 'bg-frost/70 text-navy'
                  : 'text-steel hover:bg-frost/40 hover:text-navy',
              )
            }
          >
            {t('shop')}
          </NavLink>
          <Link
            to={storePath('/cart')}
            className="relative inline-flex h-10 items-center gap-2 rounded-full border border-edge bg-paper px-4 text-sm font-semibold text-navy shadow-sm transition-colors hover:border-brand/30 hover:bg-frost/40"
            aria-label={`${t('shoppingCart')}, ${itemCount} ${itemCount === 1 ? t('item') : t('items')}`}
          >
            <ShoppingBagIcon className="h-[1.1rem] w-[1.1rem]" />
            <span className="hidden sm:inline">{t('cart')}</span>
            {itemCount > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-surface px-1.5 text-[0.65rem] font-bold text-brand-contrast">
                {itemCount > 99 ? '99+' : itemCount}
              </span>
            )}
          </Link>
        </nav>
      </div>
    </header>
  )
}
