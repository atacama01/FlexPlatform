import { useTheme } from '../../context/ThemeContext'
import { cn } from '../../lib/utils'
import { MoonIcon, SunIcon } from './icons'

interface ThemeToggleProps {
  className?: string
  labels?: {
    dark: string
    light: string
  }
}

export function ThemeToggle({ className, labels }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme()
  const nextLabel =
    theme === 'dark'
      ? (labels?.light ?? 'Switch to light mode')
      : (labels?.dark ?? 'Switch to dark mode')

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={cn(
        'inline-flex h-10 w-10 items-center justify-center rounded-full border border-edge bg-paper text-navy shadow-sm transition-colors hover:border-brand/40 hover:bg-frost/40',
        className,
      )}
      aria-label={nextLabel}
      title={nextLabel}
    >
      {theme === 'dark' ? (
        <SunIcon className="h-[1.1rem] w-[1.1rem]" />
      ) : (
        <MoonIcon className="h-[1.1rem] w-[1.1rem]" />
      )}
    </button>
  )
}
