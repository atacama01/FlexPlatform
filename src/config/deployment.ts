import { isFyndoraBrand } from './brand'

export type DeploymentTarget = 'flexstore' | 'fyndora' | 'flexstore-transition'

export const DEFAULT_STORE_SLUG = 'flex-store'

function normalizeTarget(value: string | undefined): DeploymentTarget {
  const target = value?.trim().toLowerCase()
  if (target === 'fyndora' || target === 'flexstore-transition') return target
  return 'flexstore'
}

export const deploymentTarget: DeploymentTarget = normalizeTarget(
  import.meta.env.VITE_DEPLOYMENT_TARGET,
)

/** True on any deployment that presents Fyndora to customers and sellers. */
export const isFyndoraDeployment = (): boolean =>
  deploymentTarget !== 'flexstore' || isFyndoraBrand()

function readBooleanFlag(value: string | undefined, fallback: boolean): boolean {
  const normalized = value?.trim().toLowerCase()
  if (normalized === 'true') return true
  if (normalized === 'false') return false
  return fallback
}

/**
 * UI hint only. The server enforces custom-domain ownership independently;
 * Fyndora's Functions always reject domain mutations in Phase 1.
 */
export const customDomainManagementEnabled = (): boolean => {
  if (deploymentTarget === 'fyndora') return false
  return readBooleanFlag(import.meta.env.VITE_DOMAIN_MANAGEMENT_ENABLED, true)
}
