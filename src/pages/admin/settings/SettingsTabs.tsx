import type { KeyboardEvent } from 'react'
import { cn } from '../../../lib/utils'
import {
  useStoreLanguage,
  type TranslationKey,
} from '../../../context/StoreLanguageContext'

export const settingsTabs = [
  { id: 'customization', labelKey: 'adminCustomization' },
  { id: 'delivery', labelKey: 'adminTabDelivery' },
  { id: 'contact', labelKey: 'adminTabContact' },
  { id: 'domain', labelKey: 'adminTabDomain' },
] as const

export type SettingsTabId = (typeof settingsTabs)[number]['id']

export function isSettingsTabId(value: string | null): value is SettingsTabId {
  return settingsTabs.some((tab) => tab.id === value)
}

export function SettingsTabs({
  active,
  onSelect,
}: {
  active: SettingsTabId
  onSelect: (id: SettingsTabId) => void
}) {
  const { t } = useStoreLanguage()

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = settingsTabs.findIndex((tab) => tab.id === active)
    let next = current
    if (event.key === 'ArrowRight') next = (current + 1) % settingsTabs.length
    else if (event.key === 'ArrowLeft') next = (current - 1 + settingsTabs.length) % settingsTabs.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = settingsTabs.length - 1
    else return

    event.preventDefault()
    const target = settingsTabs[next]
    onSelect(target.id)
    const button = event.currentTarget.querySelector<HTMLButtonElement>(
      `[data-tab-id="${target.id}"]`,
    )
    button?.focus()
  }

  return (
    <div
      role="tablist"
      aria-label={t('adminSettingsSections')}
      className="admin-tabs mt-5"
      onKeyDown={handleKeyDown}
    >
      {settingsTabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          id={`settings-tab-${tab.id}`}
          data-tab-id={tab.id}
          aria-selected={active === tab.id}
          aria-controls={`settings-panel-${tab.id}`}
          tabIndex={active === tab.id ? 0 : -1}
          onClick={() => onSelect(tab.id)}
          className={cn('admin-tab', active === tab.id && 'admin-tab-active')}
        >
          {t(tab.labelKey as TranslationKey)}
        </button>
      ))}
    </div>
  )
}
