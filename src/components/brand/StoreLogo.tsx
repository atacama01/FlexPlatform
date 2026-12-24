import { brandLogoUrl } from '../../config/brand'
import { cn } from '../../lib/utils'

const sizes = {
  sm: 'h-10 w-10 text-sm',
  md: 'h-12 w-12 text-base',
  lg: 'h-16 w-16 text-lg',
  xl: 'h-24 w-24 text-2xl',
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'S'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase()
}

export function StoreLogo({
  name,
  logoUrl,
  size = 'md',
  className,
  fallback = 'mark',
}: {
  name: string
  logoUrl?: string | null
  size?: keyof typeof sizes
  className?: string
  /** 'mark' shows an initials badge (seller stores). 'platform' uses the platform logo. */
  fallback?: 'mark' | 'platform'
}) {
  const src = logoUrl || (fallback === 'platform' ? brandLogoUrl : null)
  if (src) {
    return (
      <img
        src={src}
        alt={`${name} logo`}
        draggable={false}
        className={cn('shrink-0 bg-transparent object-contain', sizes[size].split(' ').slice(0, 2).join(' '), className)}
      />
    )
  }

  return (
    <div
      aria-label={`${name} logo`}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-[1rem] border border-edge/70 bg-brand-surface/10 font-display font-semibold text-brand shadow-sm',
        sizes[size],
        className,
      )}
    >
      {initials(name)}
    </div>
  )
}
