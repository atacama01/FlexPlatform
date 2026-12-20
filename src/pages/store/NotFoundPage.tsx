import { Link } from 'react-router-dom'
import { buttonStyles } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { SearchIcon } from '../../components/ui/icons'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { useStoreLanguage } from '../../context/StoreLanguageContext'
import { useStorePath } from '../../context/StoreSettingsContext'

export function NotFoundPage() {
  const { t } = useStoreLanguage()
  const storePath = useStorePath()
  useDocumentTitle(t('pageNotFound'))

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
      <EmptyState
        icon={<SearchIcon className="h-6 w-6" />}
        title={t('pageDoesNotExist')}
        description={t('pageMoved')}
        action={<Link to={storePath('/')} className={buttonStyles()}>{t('backToShop')}</Link>}
      />
    </div>
  )
}
