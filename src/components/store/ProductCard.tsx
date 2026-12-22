import { Link } from 'react-router-dom'
import { useStoreLanguage } from '../../context/StoreLanguageContext'
import { useStorePath } from '../../context/StoreSettingsContext'
import { cn } from '../../lib/utils'
import { Money } from '../ui/LtrText'
import type { Product } from '../../types/domain'
import { ImageIcon } from '../ui/icons'
import { ProductThumbnail } from '../ui/ProductThumbnail'

export function ProductCard({
  product,
  categoryName,
}: {
  product: Product
  categoryName?: string | null
}) {
  const outOfStock = product.stock_quantity <= 0
  const lowStock = product.stock_quantity > 0 && product.stock_quantity <= 5
  const { t } = useStoreLanguage()
  const storePath = useStorePath()
  const hasDiscount =
    typeof product.old_price_dzd === 'number' && product.old_price_dzd > product.price_dzd

  return (
    <div className="group block focus-visible:rounded-2xl">
      <Link to={storePath(`/product/${product.id}`)} className="block">
        <div className="relative aspect-[4/5] overflow-hidden rounded-2xl border border-edge/80 bg-frost/60">
          {product.image_url ? (
            <ProductThumbnail
              src={product.image_url}
              alt={product.name}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.025]"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-brand/40">
              <ImageIcon className="h-9 w-9" />
              <span className="text-[0.65rem] font-semibold uppercase tracking-widest">
                {t('noImage')}
              </span>
            </div>
          )}
          <div className="absolute start-3 top-3">
            {outOfStock ? (
              <span className="rounded-full bg-navy/80 px-2.5 py-1 text-[0.65rem] font-semibold text-ice backdrop-blur">
                {t('soldOut')}
              </span>
            ) : lowStock ? (
              <span className="rounded-full border border-warning/40 bg-warning-soft px-2.5 py-1 text-[0.65rem] font-semibold text-warning shadow-sm">
                {t('onlyLeft', { count: product.stock_quantity })}
              </span>
            ) : null}
          </div>
        </div>

        <div className="mt-3.5">
          {categoryName && (
            <p className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-steel">
              {categoryName}
            </p>
          )}
          <div className="mt-1 flex items-start justify-between gap-3">
            <h3 className="min-w-0 font-display text-[1.05rem] font-semibold leading-snug text-navy group-hover:text-brand">
              {product.name}
            </h3>
            <div className="shrink-0 text-end">
              {hasDiscount && (
                <p className="text-[0.8rem] font-semibold text-steel">
                  <del className="line-through decoration-danger decoration-2">
                    <Money value={product.old_price_dzd} />
                  </del>
                </p>
              )}
              <p
                className={cn(
                  'mt-0.5 text-[1.2rem] font-extrabold leading-tight tracking-tight',
                  hasDiscount ? 'text-brand-dark' : 'text-navy',
                )}
              >
                <Money value={product.price_dzd} />
              </p>
            </div>
          </div>
          {product.description && (
            <p className="mt-1.5 line-clamp-2 text-[0.8rem] leading-5 text-steel">
              {product.description}
            </p>
          )}
          <p className="mt-2 text-[0.72rem] font-medium text-steel">
            {outOfStock
              ? t('currentlyUnavailable')
              : lowStock
                ? t('sellingFast')
                : t('inStock')}
          </p>
        </div>
      </Link>
      {!outOfStock && (
        <Link
          to={storePath(`/product/${product.id}?order=now`)}
          className="mt-3 inline-flex h-10 items-center justify-center rounded-full bg-brand-surface px-4 text-xs font-semibold text-brand-contrast transition-colors hover:bg-brand-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          {t('orderNow')}
        </Link>
      )}
    </div>
  )
}
