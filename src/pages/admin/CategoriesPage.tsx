import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog, Modal } from '../../components/ui/Modal'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input } from '../../components/ui/Fields'
import { PageHeader } from '../../components/ui/PageHeader'
import { Skeleton } from '../../components/ui/Skeleton'
import {
  PencilIcon,
  PlusIcon,
  TagIcon,
  TrashIcon,
} from '../../components/ui/icons'
import { useStoreSettingsContext } from '../../context/StoreSettingsContext'
import { useToast } from '../../context/ToastContext'
import { useAsyncData } from '../../hooks/useAsyncData'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { databaseErrorMessage } from '../../lib/errors'
import { supabase } from '../../lib/supabase'
import { slugify } from '../../lib/utils'
import type { Category } from '../../types/domain'

interface CategoriesData {
  categories: Category[]
  counts: Record<string, number>
}

async function loadCategories(storeId: string | null): Promise<CategoriesData> {
  const [categoriesResult, productsResult] = await Promise.all([
    supabase.from('categories').select('*').eq('store_id', storeId ?? '').order('name', { ascending: true }),
    supabase.from('products').select('id, category_id').eq('store_id', storeId ?? ''),
  ])

  if (categoriesResult.error) throw new Error(categoriesResult.error.message)
  if (productsResult.error) throw new Error(productsResult.error.message)

  const counts: Record<string, number> = {}
  for (const product of productsResult.data || []) {
    if (product.category_id) {
      counts[product.category_id] = (counts[product.category_id] || 0) + 1
    }
  }

  return {
    categories: (categoriesResult.data || []) as Category[],
    counts,
  }
}

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function CategoriesPage() {
  useDocumentTitle('Categories')
  const { showToast } = useToast()
  const { storeId, store } = useStoreSettingsContext()
  const { data, loading, error, refresh } = useAsyncData(
    () => loadCategories(storeId),
    [storeId],
  )
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<Category | null>(null)
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [slugTouched, setSlugTouched] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null)
  const [deleting, setDeleting] = useState(false)

  const openCreate = () => {
    setEditing(null)
    setName('')
    setSlug('')
    setSlugTouched(false)
    setFormError(null)
    setEditorOpen(true)
  }

  const openEdit = (category: Category) => {
    setEditing(category)
    setName(category.name)
    setSlug(category.slug)
    setSlugTouched(true)
    setFormError(null)
    setEditorOpen(true)
  }

  const closeEditor = () => {
    if (saving) return
    setEditorOpen(false)
    setFormError(null)
  }

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)

    const trimmedName = name.trim()
    const trimmedSlug = slug.trim()

    if (trimmedName.length < 1 || trimmedName.length > 80) {
      setFormError('Enter a category name between 1 and 80 characters.')
      return
    }
    if (!slugPattern.test(trimmedSlug)) {
      setFormError('Use a slug with lowercase letters, numbers, and single hyphens.')
      return
    }

    if (store && !editing && (data?.categories.length ?? 0) >= store.max_categories) {
      setFormError(`This plan allows ${store.max_categories} categories. Upgrade the store plan to add more.`)
      return
    }

    setSaving(true)
    const result = editing
      ? await supabase
          .from('categories')
          .update({ name: trimmedName, slug: trimmedSlug })
          .eq('id', editing.id)
          .select('id')
          .single()
      : await supabase
          .from('categories')
          .insert({ store_id: storeId ?? '', name: trimmedName, slug: trimmedSlug })
          .select('id')
          .single()

    setSaving(false)

    if (result.error) {
      setFormError(databaseErrorMessage(result.error.message))
      return
    }

    setEditorOpen(false)
    showToast(editing ? 'Category updated.' : 'Category created.')
    refresh()
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    const { error: deleteError } = await supabase
      .from('categories')
      .delete()
      .eq('id', deleteTarget.id)
    setDeleting(false)

    if (deleteError) {
      showToast(databaseErrorMessage(deleteError.message), 'error')
      return
    }

    const categoryName = deleteTarget.name
    setDeleteTarget(null)
    showToast(`${categoryName} deleted. Its products are now uncategorised.`, 'info')
    refresh()
  }

  return (
    <div>
      <PageHeader
        eyebrow="Catalogue"
        title="Categories"
        description="Group products so customers can browse the collection more easily."
        actions={
          <Button
            variant="admin"
            shape="rounded"
            size="sm"
            disabled={Boolean(store && (data?.categories.length ?? 0) >= store.max_categories)}
            onClick={openCreate}
          >
            <PlusIcon className="h-4 w-4" />
            Add category
          </Button>
        }
      />

      {error && (
        <Alert tone="error" className="mt-5" title="Categories could not be loaded">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <Button variant="admin-secondary" size="sm" shape="rounded" onClick={refresh}>
              Try again
            </Button>
          </div>
        </Alert>
      )}

      {store && (data?.categories.length ?? 0) >= store.max_categories && (
        <Alert tone="warning" className="mt-5" title="Category limit reached">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>This plan allows {store.max_categories} categories. Upgrade your plan to add more.</span>
            <Link to="/admin/plan" className="inline-flex shrink-0 items-center rounded-lg border border-warning/40 bg-paper px-3 py-1.5 text-xs font-semibold text-warning hover:bg-warning-soft">View plans</Link>
          </div>
        </Alert>
      )}

      <div className="mt-5 overflow-hidden admin-panel rounded-xl border border-edge bg-paper shadow-sm">
        <div className="grid grid-cols-[1.5fr_1fr_auto] gap-4 border-b border-edge bg-frost/30 px-4 py-2.5 text-[0.68rem] font-semibold uppercase tracking-[0.1em] text-steel sm:grid-cols-[1.5fr_1fr_0.6fr_auto]">
          <span>Name</span>
          <span className="hidden sm:block">Slug</span>
          <span>Products</span>
          <span className="text-right">Actions</span>
        </div>

        {loading && !data ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-12 rounded-lg bg-frost/60" />
            ))}
          </div>
        ) : (data?.categories.length || 0) === 0 ? (
          <EmptyState
            icon={<TagIcon className="h-5 w-5" />}
            title="No categories yet"
            description="Categories are optional, but they make a larger collection easier to browse."
            action={
              <Button variant="admin" shape="rounded" size="sm" onClick={openCreate}>
                <PlusIcon className="h-4 w-4" />
                Add category
              </Button>
            }
            className="border-edge bg-frost/30 py-12"
          />
        ) : (
          <ul className="divide-y divide-edge/60">
            {data?.categories.map((category) => (
              <li
                key={category.id}
                className="grid grid-cols-[1.5fr_1fr_auto] items-center gap-4 px-4 py-3.5 sm:grid-cols-[1.5fr_1fr_0.6fr_auto]"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-navy">
                    {category.name}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-[0.68rem] text-steel/80 sm:hidden">
                    {category.slug}
                  </p>
                </div>
                <p className="hidden truncate font-mono text-xs text-steel sm:block">
                  {category.slug}
                </p>
                <p className="text-sm text-steel">
                  {data.counts[category.id] || 0}
                </p>
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEdit(category)}
                    className="rounded-lg border border-edge bg-paper p-2 text-steel transition-colors hover:bg-frost/40 hover:text-navy"
                    aria-label={`Edit ${category.name}`}
                  >
                    <PencilIcon className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(category)}
                    className="rounded-lg border border-danger/30 bg-paper p-2 text-danger transition-colors hover:bg-danger-soft"
                    aria-label={`Delete ${category.name}`}
                  >
                    <TrashIcon className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Modal
        open={editorOpen}
        onClose={closeEditor}
        title={editing ? 'Edit category' : 'Add category'}
        description="The slug is part of the category's internal identifier and must be unique."
        size="sm"
        closeDisabled={saving}
      >
        <form onSubmit={handleSave} noValidate className="space-y-4">
          <Input
            variant="admin"
            label="Name"
            required
            maxLength={80}
            value={name}
            onChange={(event) => {
              const value = event.target.value
              setName(value)
              if (!slugTouched) setSlug(slugify(value))
              setFormError(null)
            }}
            placeholder="Home and living"
            autoFocus
          />
          <Input
            variant="admin"
            label="Slug"
            required
            value={slug}
            onChange={(event) => {
              setSlug(event.target.value)
              setSlugTouched(true)
              setFormError(null)
            }}
            placeholder="home-and-living"
            hint="Lowercase letters, numbers, and hyphens only."
          />
          {formError && <Alert tone="error">{formError}</Alert>}
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="admin-secondary"
              shape="rounded"
              onClick={closeEditor}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" variant="admin" shape="rounded" loading={saving}>
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Create category'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        title={`Delete ${deleteTarget?.name || 'category'}?`}
        description="The category will be removed. Any products in it will become uncategorised; the products themselves are not deleted."
        confirmLabel="Delete category"
        cancelLabel="Keep category"
        tone="danger"
        loading={deleting}
      />
    </div>
  )
}
