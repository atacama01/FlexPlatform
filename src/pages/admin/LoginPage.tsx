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
import { useDocumentTitle } from '../../hooks/useDocumentTitle'

export function LoginPage() {
  const { session, isSeller, loading, signIn, signOut } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  useDocumentTitle('Seller sign in')

  const from =
    (location.state as { from?: string } | null)?.from &&
    (location.state as { from?: string }).from?.startsWith('/admin')
      ? (location.state as { from: string }).from
      : '/admin'

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ice">
        <FullPageLoader label="Checking your session…" />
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
      setError('Enter your email and password.')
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
              No dashboard access
            </h1>
            <p className="mt-2 text-sm leading-6 text-steel">
              This account is signed in but is not marked as the store seller.
              Grant access in Supabase, or sign in with the seller account.
            </p>
            <Button
              variant="admin"
              shape="rounded"
              fullWidth
              className="mt-6"
              onClick={() => void signOut()}
            >
              Sign out
            </Button>
            <Link
              to="/"
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-steel hover:text-brand"
            >
              <ArrowLeftIcon className="h-3.5 w-3.5" />
              Back to the shop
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
          <StoreLogo name="Flex Store" size="md" fallback="platform" />
          <span className="font-display text-xl font-semibold">Flex Store</span>
        </Link>
        <div className="max-w-md">
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.2em] text-brand-contrast/90">
            Seller workspace
          </p>
          <h1 className="mt-4 font-display text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">
            Keep the shop running, one order at a time.
          </h1>
          <p className="mt-5 text-sm leading-7 text-brand-contrast/90">
            Manage products, follow orders, set delivery fees for all 69 wilayas,
            and publish your payment details - all from one private dashboard.
          </p>
        </div>
        <p className="text-xs text-brand-contrast/80">
          This dashboard is for the store owner only.
        </p>
      </div>

      <div className="flex items-center justify-center px-4 py-12 sm:px-6">
        <div className="w-full max-w-md">
          <Link
            to="/"
            className="mb-8 inline-flex items-center gap-1.5 text-xs font-semibold text-steel hover:text-brand lg:hidden"
          >
            <ArrowLeftIcon className="h-3.5 w-3.5" />
            Back to the shop
          </Link>

          <div className="surface p-6 sm:p-8">
            <div className="flex items-center gap-2 text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-accent">
              <span className="h-px w-6 bg-accent/50" />
              Seller access
            </div>
            <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-navy">
              Sign in
            </h2>
            <p className="mt-2 text-sm leading-6 text-steel">
              Use the seller account created in Supabase. There is no public
              registration.
            </p>

            {error && (
              <Alert tone="error" className="mt-5">
                {error}
              </Alert>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
              <Input
                label="Email"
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
                  Password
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
                    placeholder="Your password"
                    className="field-base pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((current) => !current)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-2 text-steel hover:bg-frost/60 hover:text-navy"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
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
                {submitting ? 'Signing in…' : 'Sign in to dashboard'}
              </Button>
            </form>

            <div className="mt-5 flex items-start gap-2 rounded-lg bg-ice/70 px-3 py-2.5 text-[0.7rem] leading-5 text-steel">
              <LockIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Sessions are handled by Supabase Auth. Never share the seller
              password.
            </div>
          </div>

          <Link
            to="/"
            className="mt-6 hidden items-center justify-center gap-1.5 text-xs font-semibold text-steel hover:text-brand lg:flex"
          >
            <ArrowLeftIcon className="h-3.5 w-3.5" />
            Back to the shop
          </Link>
        </div>
      </div>
    </div>
  )
}
