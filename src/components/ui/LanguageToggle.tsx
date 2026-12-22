import { useStoreLanguage } from '../../context/StoreLanguageContext'
import { cn } from '../../lib/utils'

export function LanguageToggle({ className }: { className?: string }) {
  const { language, isArabic, toggleLanguage, t } = useStoreLanguage()
  const label = isArabic ? t('switchToEnglish') : t('switchToArabic')

  return (
    <button
      type="button"
      onClick={toggleLanguage}
      className={cn(
        'inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-full border border-edge bg-paper px-3 text-xs font-semibold text-navy transition-colors hover:border-brand/30 hover:bg-frost/40',
        className,
      )}
      aria-label={label}
      title={label}
    >
      {language === 'ar' ? 'EN' : 'عربي'}
    </button>
  )
}
