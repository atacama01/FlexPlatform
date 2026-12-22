import { FullPageLoader } from '../../components/ui/Spinner'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { LockIcon } from '../../components/ui/icons'
import { useAuth } from '../../context/AuthContext'
import { useStoreLanguage } from '../../context/StoreLanguageContext'
import { Navigate, Outlet, useLocation } from 'react-router-dom'

export function SellerRoute() {
  const { session, isSeller, loading, signOut } = useAuth()
  const { t } = useStoreLanguage()
  const location = useLocation()

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-frost/30">
        <FullPageLoader label={t('adminCheckingAccount')} />
      </div>
    )
  }

  if (!session) {
    return (
      <Navigate
        to="/admin/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    )
  }

  if (!isSeller) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-frost/30 px-4 py-12">
        <div className="w-full max-w-lg">
          <EmptyState
            icon={<LockIcon className="h-6 w-6" />}
            title={t('adminNotSellerTitle')}
            description={t('adminNotSellerDesc')}
            action={
              <Button
                variant="admin"
                shape="rounded"
                onClick={() => void signOut()}
              >
                {t('adminSignOut')}
              </Button>
            }
          />
        </div>
      </div>
    )
  }

  return <Outlet />
}
