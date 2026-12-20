import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { Badge, type BadgeTone } from '../../components/ui/Badge'
import { Button, buttonStyles } from '../../components/ui/Button'
import { Input, Select } from '../../components/ui/Fields'
import { Modal } from '../../components/ui/Modal'
import { PageHeader } from '../../components/ui/PageHeader'
import { Skeleton } from '../../components/ui/Skeleton'
import { ExternalLinkIcon, PlusIcon, RefreshIcon } from '../../components/ui/icons'
import { useAuth } from '../../context/AuthContext'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import {
  createSellerStore,
  fetchPlatform,
  setPlatformPaused,
  updatePlatformStore,
  type PlatformState,
  type PlatformStore,
} from '../../lib/platform'
import { copyText } from '../../lib/clipboard'
import { errorMessage } from '../../lib/errors'
import { PLANS } from '../../lib/plans'
import { slugify } from '../../lib/utils'
import type { PlanKey, StoreStatus } from '../../types/domain'

const planTone: Record<PlanKey, BadgeTone> = {
  free: 'neutral', starter: 'brand', pro: 'success',
}

function UsageBar({ used, limit }: { used: number; limit: number }) {
  const percent = Math.min(100, Math.round((used / Math.max(limit, 1)) * 100))
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-frost">
        <div
          className={`h-full rounded-full ${percent >= 90 ? 'bg-danger' : 'bg-brand-surface'}`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className="whitespace-nowrap text-xs text-steel">{used} / {limit}</span>
    </div>
  )
}

interface NewSellerForm {
  fullName: string
  email: string
  password: string
  storeName: string
  slug: string
  plan: PlanKey
}

const emptySeller: NewSellerForm = {
  fullName: '', email: '', password: '', storeName: '', slug: '', plan: 'free',
}

export function PlatformPage() {
  useDocumentTitle('Platform controls')
  const { isSuperAdmin } = useAuth()
  const [stores, setStores] = useState<PlatformStore[]>([])
  const [platform, setPlatform] = useState<PlatformState | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState<NewSellerForm>(emptySeller)
  const [formError, setFormError] = useState<string | null>(null)
  const [createdLogin, setCreatedLogin] = useState<{ email: string; temporaryPassword: string } | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const response = await fetchPlatform()
      setStores(response.stores || [])
      setPlatform(response.platform || null)
    } catch (error) {
      setLoadError(errorMessage(error))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const changeStore = async (
    store: PlatformStore,
    patch: { plan?: PlanKey; status?: StoreStatus; removeBranding?: boolean },
  ) => {
    setBusyId(store.id)
    setLoadError(null)
    try {
      const response = await updatePlatformStore({ storeId: store.id, ...patch })
      if (response.store) {
        setStores((current) => current.map((item) =>
          item.id === store.id ? { ...item, ...response.store } : item,
        ))
      }
    } catch (error) {
      setLoadError(errorMessage(error))
    } finally {
      setBusyId(null)
    }
  }

  const togglePause = async () => {
    if (!platform) return
    setBusyId('platform')
    try {
      const next = await setPlatformPaused(
        !platform.paused,
        !platform.paused ? 'The platform is temporarily paused. Please try again soon.' : undefined,
      )
      setPlatform(next)
    } catch (error) {
      setLoadError(errorMessage(error))
    } finally {
      setBusyId(null)
    }
  }

  const handleCreate = async () => {
    setFormError(null)
    if (!form.fullName.trim() || !form.email.trim() || form.password.length < 8 ||
        !form.storeName.trim() || !form.slug.trim()) {
      setFormError('Complete every field. The password must be at least 8 characters.')
      return
    }
    setBusyId('create')
    try {
      const response = await createSellerStore({ ...form, slug: slugify(form.slug) })
      setCreatedLogin(response.login || null)
      setForm(emptySeller)
      await load()
    } catch (error) {
      setFormError(errorMessage(error))
    } finally {
      setBusyId(null)
    }
  }

  if (!isSuperAdmin) {
    return (
      <Alert tone="error" title="Restricted area">
        Only the platform super admin can manage stores and plans.
      </Alert>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Super admin"
        title="Platform controls"
        description="Onboard sellers, change plans, and keep platform usage inside the free-tier safety limits."
        actions={<Button variant="admin-secondary" size="sm" shape="rounded" onClick={() => void load()}><RefreshIcon className="h-4 w-4" /> Refresh</Button>}
      />

      {loadError && <Alert tone="error" title="Something went wrong">{loadError}</Alert>}

      <section className="admin-panel rounded-xl border border-edge bg-paper p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-navy">Global pause</h2>
            <p className="mt-1 text-sm text-steel">
              Immediately stop every storefront from accepting new orders. Existing orders and admin access stay available.
            </p>
          </div>
          <Button
            variant={platform?.paused ? 'admin' : 'danger'}
            size="sm"
            shape="rounded"
            disabled={busyId === 'platform' || !platform}
            onClick={() => void togglePause()}
          >
            {platform?.paused ? 'Resume all stores' : 'Pause all stores'}
          </Button>
        </div>
        {platform?.paused && (
          <p className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
            Orders are paused: {platform.paused_message}
          </p>
        )}
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold text-navy">Seller stores</h2>
          <Button variant="admin" size="sm" shape="rounded" onClick={() => { setFormError(null); setCreatedLogin(null); setCreating(true) }}>
            <PlusIcon className="h-4 w-4" /> Add seller
          </Button>
        </div>

        {loading && !stores.length ? (
          <div className="space-y-3"><Skeleton className="h-24 w-full rounded-xl bg-frost" /><Skeleton className="h-24 w-full rounded-xl bg-frost" /></div>
        ) : stores.length === 0 ? (
          <Alert tone="info" title="No stores yet">Add your first seller to create a storefront.</Alert>
        ) : (
          <div className="space-y-3">
            {stores.map((store) => (
              <div key={store.id} className="admin-panel rounded-xl border border-edge bg-paper p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-base font-semibold text-navy">{store.name}</h3>
                      <Badge tone={planTone[store.plan]}>{store.plan}</Badge>
                      <Badge tone={store.status === 'active' ? 'success' : 'danger'}>{store.status}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-steel">
                      /s/{store.slug} · {store.owner_name || 'No owner'} · created {new Date(store.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link
                      to={store.slug === 'flex-store' ? '/' : `/s/${store.slug}`}
                      className={buttonStyles({ variant: 'admin-secondary', size: 'sm', shape: 'rounded' })}
                    >
                      <ExternalLinkIcon className="h-4 w-4" /> View store
                    </Link>
                  </div>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div><p className="mb-1 text-xs font-semibold text-navy">Products</p><UsageBar used={store.products} limit={store.max_products} /></div>
                  <div><p className="mb-1 text-xs font-semibold text-navy">Orders this month</p><UsageBar used={store.orders_this_month} limit={store.max_orders_per_month} /></div>
                  <div><p className="mb-1 text-xs font-semibold text-navy">Images</p><span className="text-xs text-steel">Limit {store.max_images}</span></div>
                  <div><p className="mb-1 text-xs font-semibold text-navy">Categories</p><span className="text-xs text-steel">Limit {store.max_categories}</span></div>
                </div>

                <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-edge pt-4">
                  <label className="min-w-40 flex-1">
                    <span className="mb-1 block text-xs font-semibold text-navy">Plan</span>
                    <Select
                      value={store.plan}
                      disabled={busyId === store.id}
                      onChange={(event) => void changeStore(store, { plan: event.target.value as PlanKey })}
                    >
                      {PLANS.map((plan) => <option key={plan.key} value={plan.key}>{plan.name} — {plan.priceLabel}</option>)}
                    </Select>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-navy">
                    <input
                      type="checkbox"
                      checked={!store.remove_branding}
                      disabled={busyId === store.id}
                      onChange={(event) => void changeStore(store, { removeBranding: !event.target.checked })}
                    />
                    Show “Powered by Flex Store”
                  </label>
                  <Button
                    variant={store.status === 'active' ? 'admin-secondary' : 'admin'}
                    size="sm"
                    shape="rounded"
                    disabled={busyId === store.id}
                    onClick={() => void changeStore(store, { status: store.status === 'active' ? 'suspended' : 'active' })}
                  >
                    {store.status === 'active' ? 'Suspend store' : 'Activate store'}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="admin-panel rounded-xl border border-edge bg-paper p-5">
        <h2 className="font-display text-lg font-semibold text-navy">Plan pricing</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {PLANS.map((plan) => (
            <div key={plan.key} className="rounded-xl border border-edge bg-frost/60 p-4">
              <p className="font-display text-base font-semibold text-navy">{plan.name}</p>
              <p className="mt-1 text-sm font-semibold text-brand">{plan.priceLabel}</p>
              <p className="mt-3 text-xs leading-5 text-steel">
                {plan.maxProducts} products · {plan.maxOrdersPerMonth} orders/month · {plan.maxImages} images · {plan.maxCategories} categories
              </p>
              <p className="mt-2 text-xs text-steel">
                {plan.key === 'pro' ? 'Customer emails optional · no Flex Store badge' : 'Customer emails off · Flex Store badge shown'}
              </p>
            </div>
          ))}
        </div>
      </section>

      <Modal
        open={creating}
        onClose={() => setCreating(false)}
        title="Add a seller store"
        description="Creates the seller login and an empty storefront. Share the credentials with the seller manually."
        footer={
          <>
            <Button variant="admin-secondary" size="sm" shape="rounded" onClick={() => setCreating(false)}>Close</Button>
            <Button variant="admin" size="sm" shape="rounded" disabled={busyId === 'create'} onClick={() => void handleCreate()}>
              Create store
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {createdLogin && (
            <Alert tone="success" title="Seller account created">
              <p>Email: <strong>{createdLogin.email}</strong></p>
              <p>Temporary password: <strong>{createdLogin.temporaryPassword}</strong></p>
              <Button
                variant="admin-secondary"
                size="sm"
                shape="rounded"
                onClick={() => void copyText(`${createdLogin.email}\n${createdLogin.temporaryPassword}`)}
              >
                Copy credentials
              </Button>
            </Alert>
          )}
          {formError && <Alert tone="error" title="Could not create the store">{formError}</Alert>}
          <label className="block"><span className="mb-1 block text-xs font-semibold text-navy">Seller name</span><Input value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} /></label>
          <label className="block"><span className="mb-1 block text-xs font-semibold text-navy">Seller email</span><Input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
          <label className="block"><span className="mb-1 block text-xs font-semibold text-navy">Temporary password</span><Input type="text" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></label>
          <label className="block"><span className="mb-1 block text-xs font-semibold text-navy">Store name</span><Input value={form.storeName} onChange={(event) => setForm({ ...form, storeName: event.target.value, slug: form.slug || slugify(event.target.value) })} /></label>
          <label className="block"><span className="mb-1 block text-xs font-semibold text-navy">Store URL (/s/…)</span><Input value={form.slug} onChange={(event) => setForm({ ...form, slug: slugify(event.target.value) })} /></label>
          <label className="block"><span className="mb-1 block text-xs font-semibold text-navy">Plan</span>
            <Select value={form.plan} onChange={(event) => setForm({ ...form, plan: event.target.value as PlanKey })}>
              {PLANS.map((plan) => <option key={plan.key} value={plan.key}>{plan.name} — {plan.priceLabel}</option>)}
            </Select>
          </label>
        </div>
      </Modal>
    </div>
  )
}
