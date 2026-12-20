import { Link } from 'react-router-dom'
import { useStorePath, useStoreSettingsContext } from '../../context/StoreSettingsContext'
import { StoreLogo } from '../brand/StoreLogo'
import { useStoreLanguage } from '../../context/StoreLanguageContext'
import { MailIcon, PhoneIcon } from '../ui/icons'

const currentYear = new Date().getFullYear()

export function StoreFooter() {
  const { settings, store } = useStoreSettingsContext()
  const storePath = useStorePath()
  const { t } = useStoreLanguage()
  const storeName = settings?.store_name || store?.name || t('store')

  return (
    <footer className="mt-20 border-t border-edge bg-frost/60">
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr] lg:px-8">
        <div>
          <div className="flex items-center gap-3">
            <StoreLogo
              name={storeName}
              logoUrl={settings?.logo_url}
              size="md"
            />
            <span className="font-display text-xl font-semibold text-navy">
              {storeName}
            </span>
          </div>
          <p className="mt-4 max-w-sm text-sm leading-6 text-steel">
            {settings?.store_description ||
              t('defaultStoreDescription')}
          </p>
        </div>

        <div>
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-steel">
            {t('contact')}
          </p>
          <div className="mt-4 space-y-2.5 text-sm">
            {settings?.contact_phone ? (
              <a
                href={`tel:${settings.contact_phone.replace(/\s/g, '')}`}
                className="flex items-center gap-2 text-navy/80 hover:text-brand"
                dir="ltr"
              >
                <PhoneIcon className="h-4 w-4 text-brand" />
                <span dir="ltr" className="inline-block">{settings.contact_phone}</span>
              </a>
            ) : (
              <p className="text-steel">{t('contactDetailsComingSoon')}</p>
            )}
            {settings?.contact_email && (
              <a
                href={`mailto:${settings.contact_email}`}
                className="flex items-center gap-2 break-all text-navy/80 hover:text-brand"
              >
                <MailIcon className="h-4 w-4 shrink-0 text-brand" />
                {settings.contact_email}
              </a>
            )}
          </div>
        </div>

        <div>
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-steel">
            {t('store')}
          </p>
          <div className="mt-4 space-y-2.5 text-sm">
            <Link to={storePath('/cart')} className="block text-navy/80 hover:text-brand">
              {t('shoppingCart')}
            </Link>
            {settings?.payment_page_enabled && (
              <Link
                to={storePath(`/pay/${settings.payment_slug}`)}
                className="block text-navy/80 hover:text-brand"
              >
                {t('paymentInformation')}
              </Link>
            )}
            <Link
              to="/admin/login"
              className="block text-steel/80 hover:text-brand"
            >
              {t('sellerAccess')}
            </Link>
          </div>
        </div>
      </div>

      <div className="border-t border-edge/70">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-4 py-5 text-xs text-steel sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>
            © {currentYear} {storeName}. {t('allRightsReserved')}
          </p>
          <p>
            {store && !store.remove_branding ? t('poweredByFlexStore') : t('madeForSimpleShopping')}
          </p>
        </div>
      </div>
    </footer>
  )
}
