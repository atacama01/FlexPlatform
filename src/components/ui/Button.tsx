import type { ButtonHTMLAttributes } from 'react'
import { cn } from '../../lib/utils'
import { Spinner } from './Spinner'

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'outline'
  | 'ghost'
  | 'danger'
  | 'admin'
  | 'admin-secondary'
  | 'admin-danger'

export type ButtonSize = 'sm' | 'md' | 'lg'
export type ButtonShape = 'pill' | 'rounded'

interface ButtonStyleOptions {
  variant?: ButtonVariant
  size?: ButtonSize
  shape?: ButtonShape
  fullWidth?: boolean
  className?: string
}

const variants: Record<ButtonVariant, string> = {
  primary:
    'bg-brand-surface text-brand-contrast shadow-sm hover:bg-brand-surface-hover active:translate-y-px disabled:bg-frost disabled:text-steel disabled:shadow-none',
  secondary:
    'bg-frost text-navy hover:bg-frost/80 active:translate-y-px disabled:bg-frost/60 disabled:text-steel',
  outline:
    'border border-edge bg-transparent text-navy hover:border-brand/40 hover:bg-paper active:translate-y-px disabled:border-edge disabled:text-steel',
  ghost: 'bg-transparent text-navy hover:bg-frost/60 active:translate-y-px disabled:text-steel',
  danger:
    'bg-danger-surface text-brand-contrast shadow-sm hover:bg-danger-surface-hover active:translate-y-px disabled:bg-frost disabled:text-steel disabled:shadow-none',
  admin:
    'bg-brand-surface text-brand-contrast shadow-sm hover:bg-brand-surface-hover active:translate-y-px disabled:bg-frost disabled:text-steel disabled:shadow-none',
  'admin-secondary':
    'border border-edge bg-paper text-navy shadow-sm hover:border-brand/40 hover:bg-frost/40 active:translate-y-px disabled:border-edge disabled:bg-paper disabled:text-steel disabled:shadow-none',
  'admin-danger':
    'border border-danger/30 bg-paper text-danger shadow-sm hover:bg-danger-soft active:translate-y-px disabled:border-edge disabled:bg-paper disabled:text-steel',
}

const sizes: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-[0.8rem]',
  md: 'h-11 px-5 text-sm',
  lg: 'h-12 px-6 text-[0.925rem]',
}

const shapes: Record<ButtonShape, string> = {
  pill: 'rounded-full',
  rounded: 'rounded-lg',
}

export function buttonStyles({
  variant = 'primary',
  size = 'md',
  shape = 'pill',
  fullWidth = false,
  className,
}: ButtonStyleOptions = {}): string {
  return cn(
    'ui-button inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-semibold disabled:cursor-not-allowed',
    (variant === 'primary' || variant === 'admin') && 'ui-button-brand',
    variants[variant],
    sizes[size],
    shapes[shape],
    fullWidth && 'w-full',
    className,
  )
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  shape?: ButtonShape
  fullWidth?: boolean
  loading?: boolean
}

export function Button({
  children,
  className,
  variant = 'primary',
  size = 'md',
  shape = 'pill',
  fullWidth = false,
  loading = false,
  disabled,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonStyles({ variant, size, shape, fullWidth, className })}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <Spinner className="h-4 w-4" />}
      {children}
    </button>
  )
}
