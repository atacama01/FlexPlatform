import { isFyndoraBrand } from './brand'
import type { Env } from './types'

export type ServerDeploymentTarget = 'flexstore' | 'fyndora' | 'flexstore-transition'

export function serverDeploymentTarget(env: Env): ServerDeploymentTarget {
  const target = env.DEPLOYMENT_TARGET?.trim().toLowerCase()
  if (target === 'fyndora' || target === 'flexstore-transition') return target
  return 'flexstore'
}

/**
 * Explicit fail-closed guard for custom-domain management.
 *
 * Missing Cloudflare credentials alone is not sufficient protection: Fyndora's
 * deployment always fails closed even if credentials are accidentally present.
 * Legacy Flex Store (no flags) keeps its existing behavior.
 */
export function isDomainManagementEnabled(env: Env): boolean {
  const flag = env.CUSTOM_DOMAIN_MANAGEMENT_ENABLED?.trim().toLowerCase()
  if (flag === 'false') return false
  if (serverDeploymentTarget(env) === 'fyndora') return false
  if (isFyndoraBrand(env) && flag !== 'true') return false
  return true
}

export function domainManagementDisabledMessage(env: Env): string {
  return isFyndoraBrand(env)
    ? 'Custom-domain management is not available on this deployment.'
    : 'Custom domains are not configured.'
}
