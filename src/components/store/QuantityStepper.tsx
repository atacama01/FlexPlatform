import { useStoreLanguage } from '../../context/StoreLanguageContext'
import { MinusIcon, PlusIcon } from '../ui/icons'

export function QuantityStepper({
  value,
  onChange,
  max = 99,
  disabled = false,
}: {
  value: number
  onChange: (value: number) => void
  max?: number
  disabled?: boolean
}) {
  const safeMax = Math.max(1, Math.min(99, max))
  const { t } = useStoreLanguage()

  return (
    <div className="inline-flex h-11 items-stretch overflow-hidden rounded-full border border-edge bg-paper">
      <button
        type="button"
        onClick={() => onChange(Math.max(1, value - 1))}
        disabled={disabled || value <= 1}
        className="flex w-11 items-center justify-center text-navy transition-colors hover:bg-frost/60 disabled:opacity-35"
        aria-label={t('decreaseQuantity')}
      >
        <MinusIcon className="h-4 w-4" />
      </button>
      <input
        type="number"
        min={1}
        max={safeMax}
        value={value}
        disabled={disabled}
        onChange={(event) => {
          const next = Number(event.target.value)
          if (!Number.isFinite(next)) return
          onChange(Math.max(1, Math.min(safeMax, Math.floor(next))))
        }}
        className="w-11 border-x border-edge bg-transparent text-center text-sm font-semibold text-navy outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        aria-label={t('quantity')}
      />
      <button
        type="button"
        onClick={() => onChange(Math.min(safeMax, value + 1))}
        disabled={disabled || value >= safeMax}
        className="flex w-11 items-center justify-center text-navy transition-colors hover:bg-frost/60 disabled:opacity-35"
        aria-label={t('increaseQuantity')}
      >
        <PlusIcon className="h-4 w-4" />
      </button>
    </div>
  )
}
