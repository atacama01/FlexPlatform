import { describe, expect, it } from 'vitest'
import {
  canRetryDomainCleanup,
  isDomainActive,
  isDomainPlanAllowed,
  normalizeHostname,
  storeBelongsToUser,
  validateCustomHostname,
} from '../../functions/_lib/domain'

describe('custom domain validation', () => {
  it('normalizes and accepts a valid subdomain', () => {
    expect(normalizeHostname('  Shop.Example.com.  ')).toBe('shop.example.com')
    expect(validateCustomHostname('https://shop.example.com/path', 'flexstore-ivn.pages.dev')).toEqual({
      ok: true,
      hostname: 'shop.example.com',
    })
  })

  it('rejects apex and platform hostnames', () => {
    expect(validateCustomHostname('example.com').code).toBe('APEX_NOT_SUPPORTED')
    expect(validateCustomHostname('flexstore-ivn.pages.dev', 'flexstore-ivn.pages.dev').code).toBe('PLATFORM_HOSTNAME')
    expect(validateCustomHostname('foo.pages.dev').code).toBe('PLATFORM_HOSTNAME')
  })

  it('rejects malformed hostnames', () => {
    expect(validateCustomHostname('bad host.com').ok).toBe(false)
    expect(validateCustomHostname('127.0.0.1').ok).toBe(false)
    expect(validateCustomHostname('a.b').ok).toBe(false)
  })

  it('enforces plan and ownership', () => {
    expect(isDomainPlanAllowed('free')).toBe(false)
    expect(isDomainPlanAllowed('starter')).toBe(true)
    expect(isDomainPlanAllowed('pro')).toBe(true)
    expect(storeBelongsToUser({ id: 's', owner_user_id: 'u1', plan: 'pro' }, 'u1')).toBe(true)
    expect(storeBelongsToUser({ id: 's', owner_user_id: 'u1', plan: 'pro' }, 'u2')).toBe(false)
    expect(storeBelongsToUser(null, 'u1')).toBe(false)
  })

  it('only resolves active domains and permits retryable cleanup', () => {
    expect(isDomainActive({ status: 'active' })).toBe(true)
    expect(isDomainActive({ status: 'pending_dns' })).toBe(false)
    expect(isDomainActive({ status: 'cleanup_failed' })).toBe(false)
    expect(isDomainActive(null)).toBe(false)
    expect(canRetryDomainCleanup({ status: 'cleanup_failed' })).toBe(true)
    expect(canRetryDomainCleanup({ status: 'error' })).toBe(false)
  })
})
