import { FullPageLoader } from '../../components/ui/Spinner'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { LockIcon } from '../../components/ui/icons'
import { useAuth } from '../../context/AuthContext'
import { Navigate, Outlet, useLocation } from 'react-router-dom'

export function SellerRoute() {
  const { session, isSeller, loading, signOut } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-frost/30">
        <FullPageLoader label="Checking your seller account…" />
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
            title="This account is not a seller"
            description="You are signed in, but this account does not have dashboard access. Ask the store owner to grant seller access in Supabase, or sign in with the seller account."
            action={
              <Button
                variant="admin"
                shape="rounded"
                onClick={() => void signOut()}
              >
                Sign out
              </Button>
            }
          />
        </div>
      </div>
    )
  }

  return <Outlet />
}
