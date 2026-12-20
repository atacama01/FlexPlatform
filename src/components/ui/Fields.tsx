import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { cn } from '../../lib/utils'

type FieldVariant = 'store' | 'admin'

interface SharedFieldProps {
  label?: ReactNode
  error?: string
  hint?: ReactNode
  wrapperClassName?: string
  variant?: FieldVariant
}

function FieldShell({
  label,
  error,
  hint,
  wrapperClassName,
  variant = 'store',
  htmlFor,
  children,
  required,
}: SharedFieldProps & {
  htmlFor: string
  children: ReactNode
  required?: boolean
}) {
  return (
    <div className={wrapperClassName}>
      {label && (
        <label
          htmlFor={htmlFor}
          className={cn(
            'mb-1.5 block font-semibold',
            variant === 'store'
              ? 'text-[0.8rem] tracking-wide text-navy'
              : 'text-[0.8rem] text-navy',
          )}
        >
          {label}
          {required && (
            <span className="ms-1 text-accent" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      {children}
      {error ? (
        <p
          className={cn(
            'mt-1.5 text-xs font-medium',
            variant === 'store' ? 'text-danger' : 'text-danger',
          )}
        >
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs leading-5 text-steel">{hint}</p>
      ) : null}
    </div>
  )
}

function controlClass(
  variant: FieldVariant,
  error: string | undefined,
  className: string | undefined,
): string {
  return cn(
    variant === 'store' ? 'field-base' : 'admin-field',
    error &&
      (variant === 'store' ? 'field-error' : 'border-danger/30 bg-danger-soft'),
    className,
  )
}

interface InputProps
  extends InputHTMLAttributes<HTMLInputElement>,
    SharedFieldProps {}

export function Input({
  label,
  error,
  hint,
  wrapperClassName,
  variant = 'store',
  id,
  className,
  required,
  ...props
}: InputProps) {
  const generatedId = useId()
  const controlId = id || generatedId
  return (
    <FieldShell
      label={label}
      error={error}
      hint={hint}
      wrapperClassName={wrapperClassName}
      variant={variant}
      htmlFor={controlId}
      required={required}
    >
      <input
        id={controlId}
        required={required}
        aria-invalid={error ? true : undefined}
        className={controlClass(variant, error, className)}
        {...props}
      />
    </FieldShell>
  )
}

interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement>,
    SharedFieldProps {}

export function Textarea({
  label,
  error,
  hint,
  wrapperClassName,
  variant = 'store',
  id,
  className,
  required,
  ...props
}: TextareaProps) {
  const generatedId = useId()
  const controlId = id || generatedId
  return (
    <FieldShell
      label={label}
      error={error}
      hint={hint}
      wrapperClassName={wrapperClassName}
      variant={variant}
      htmlFor={controlId}
      required={required}
    >
      <textarea
        id={controlId}
        required={required}
        aria-invalid={error ? true : undefined}
        className={controlClass(variant, error, cn('min-h-24 resize-y', className))}
        {...props}
      />
    </FieldShell>
  )
}

interface SelectProps
  extends SelectHTMLAttributes<HTMLSelectElement>,
    SharedFieldProps {}

export function Select({
  label,
  error,
  hint,
  wrapperClassName,
  variant = 'store',
  id,
  className,
  required,
  children,
  ...props
}: SelectProps) {
  const generatedId = useId()
  const controlId = id || generatedId
  return (
    <FieldShell
      label={label}
      error={error}
      hint={hint}
      wrapperClassName={wrapperClassName}
      variant={variant}
      htmlFor={controlId}
      required={required}
    >
      <select
        id={controlId}
        required={required}
        aria-invalid={error ? true : undefined}
        className={controlClass(variant, error, cn('appearance-none pr-9', className))}
        {...props}
      >
        {children}
      </select>
    </FieldShell>
  )
}
