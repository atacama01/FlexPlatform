import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { StoreLogo } from '../../components/brand/StoreLogo'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Fields'
import { ThemeToggle } from '../../components/ui/ThemeToggle'
import {
  ArrowLeftIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
} from '../../components/ui/icons'
import { FullPageLoader } from '../../components/ui/Spinner'
import { useAuth } from '../../context/AuthContext'
import { useStoreLanguage } from '../../context/StoreLanguageContext'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { brandName } from '../../config/brand'

export function LoginPage() {
  const { session, isSeller, loading, signIn, signOut } = useAuth()
  const { t } = useStoreLanguage()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  useDocumentTitle(t('adminSellerSignIn'))

  const from =
    (location.state as { from?: string } | null)?.from &&
    (location.state as { from?: string }).from?.startsWith('/admin')
      ? (location.state as { from: string }).from
      : '/admin'

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ice">
        <FullPageLoader label={t('adminCheckingSession')} />
      </div>
    )
  }

  if (session && isSeller) {
    return <Navigate to={from} replace />
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)

    if (!email.trim() || !password) {
      setError(t('adminEnterCredentials'))
      return
    }

    setSubmitting(true)
    const signInError = await signIn(email, password)
    setSubmitting(false)

    if (signInError) {
      setError(signInError)
      return
    }
    navigate(from, { replace: true })
  }

  if (session && !isSeller) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ice px-4 py-12">
        <div className="w-full max-w-md">
          <div className="surface p-6 text-center sm:p-8">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-warning-soft text-warning ring-1 ring-warning/40">
              <LockIcon className="h-6 w-6" />
            </div>
            <h1 className="mt-4 font-display text-2xl font-semibold text-navy">
              {t('adminNoAccessTitle')}
            </h1>
            <p className="mt-2 text-sm leading-6 text-steel">
              {t('adminNoAccessDesc')}
            </p>
            <Button
              variant="admin"
              shape="rounded"
              fullWidth
              className="mt-6"
              onClick={() => void signOut()}
            >
              {t('adminSignOut')}
            </Button>
            <Link
              to="/"
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-steel hover:text-brand"
            >
              <ArrowLeftIcon className="h-3.5 w-3.5" />
              {t('adminBackToShop')}
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="grid min-h-screen bg-ice lg:grid-cols-[1.05fr_1fr]">
      <div className="pointer-events-none fixed inset-x-0 top-4 z-20 flex justify-end px-4 sm:px-6">
        <ThemeToggle className="pointer-events-auto shadow-md" />
      </div>
      <div className="hidden flex-col justify-between bg-brand-surface p-10 text-brand-contrast lg:flex xl:p-14">
        <Link to="/" className="flex items-center gap-3">
          <StoreLogo name={brandName} size="md" fallback="platform" />
          <span className="font-display text-xl font-semibold">{brandName}</span>
        </Link>
        <div className="max-w-md">
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.2em] text-brand-contrast/90">
            {t('adminSellerWorkspace')}
          </p>
          <h1 className="mt-4 font-display text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">
            {t('adminLoginHeroTitle')}
          </h1>
          <p className="mt-5 text-sm leading-7 text-brand-contrast/90">
            {t('adminLoginHeroDesc')}
          </p>
        </div>
        <p className="text-xs text-brand-contrast/80">
          {t('adminLoginOwnerOnly')}
        </p>
      </div>

      <div className="flex items-center justify-center px-4 py-12 sm:px-6">
        <div className="w-full max-w-md">
          <Link
            to="/"
            className="mb-8 inline-flex items-center gap-1.5 text-xs font-semibold text-steel hover:text-brand lg:hidden"
          >
            <ArrowLeftIcon className="h-3.5 w-3.5" />
            {t('adminBackToShop')}
          </Link>

          <div className="surface p-6 sm:p-8">
            <div className="flex items-center gap-2 text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-accent">
              <span className="h-px w-6 bg-accent/50" />
              {t('adminSellerAccess')}
            </div>
            <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-navy">
              {t('adminSignIn')}
            </h2>
            <p className="mt-2 text-sm leading-6 text-steel">
              {t('adminSignInDesc')}
            </p>

            {error && (
              <Alert tone="error" className="mt-5">
                {error}
              </Alert>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
              <Input
                label={t('adminEmail')}
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="owner@example.com"
              />
              <div>
                <label
                  htmlFor="seller-password"
                  className="mb-1.5 block text-[0.8rem] font-semibold tracking-wide text-navy"
                >
                  {t('adminPassword')}
                  <span className="ml-1 text-accent" aria-hidden="true">
                    *
                  </span>
                </label>
                <div className="relative">
                  <input
                    id="seller-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={t('adminPasswordPlaceholder')}
                    className="field-base pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((current) => !current)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-2 text-steel hover:bg-frost/60 hover:text-navy"
                    aria-label={showPassword ? t('adminHidePassword') : t('adminShowPassword')}
                  >
                    {showPassword ? (
                      <EyeOffIcon className="h-4 w-4" />
                    ) : (
                      <EyeIcon className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                size="lg"
                fullWidth
                loading={submitting}
                className="mt-2"
              >
                {submitting ? t('adminSigningIn') : t('adminSignInAction')}
              </Button>
            </form>

            <div className="mt-5 flex items-start gap-2 rounded-lg bg-ice/70 px-3 py-2.5 text-[0.7rem] leading-5 text-steel">
              <LockIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {t('adminSessionNote')}
            </div>
          </div>

          <Link
            to="/"
            className="mt-6 hidden items-center justify-center gap-1.5 text-xs font-semibold text-steel hover:text-brand lg:flex"
          >
            <ArrowLeftIcon className="h-3.5 w-3.5" />
            {t('adminBackToShop')}
          </Link>
        </div>
      </div>
    </div>
  )
}
