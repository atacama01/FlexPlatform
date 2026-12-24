import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { validateTarget } = await import('./deploy.mjs')

const SUPABASE_URL = 'https://example.supabase.co'

const fyndoraFrontend = [
  `VITE_SUPABASE_URL=${SUPABASE_URL}`,
  'VITE_SUPABASE_ANON_KEY=public-anon-key',
  'VITE_SITE_URL=https://fyndora.pages.dev',
  'VITE_BRAND_NAME=Fyndora',
  'VITE_DEPLOYMENT_TARGET=fyndora',
  'VITE_DOMAIN_MANAGEMENT_ENABLED=false',
].join('\n')

const fyndoraRuntime = [
  `SUPABASE_URL=${SUPABASE_URL}`,
  'SUPABASE_SERVICE_ROLE_KEY=service-key',
  'SITE_URL=https://fyndora.pages.dev',
  'IP_HASH_SALT=salt',
  'BRAND_NAME=Fyndora',
  'DEPLOYMENT_TARGET=fyndora',
  'CUSTOM_DOMAIN_MANAGEMENT_ENABLED=false',
].join('\n')

let originalCwd
let tempDir

function writeEnv(name, content) {
  writeFileSync(join(tempDir, name), content, 'utf8')
}

beforeEach(() => {
  originalCwd = process.cwd()
  tempDir = mkdtempSync(join(tmpdir(), 'fyndora-deploy-'))
  process.chdir(tempDir)
})

afterEach(() => {
  process.chdir(originalCwd)
  rmSync(tempDir, { recursive: true, force: true })
})

describe('deploy target guards', () => {
  it('accepts a consistent Fyndora configuration', () => {
    writeEnv('.env.fyndora', fyndoraFrontend)
    writeEnv('.dev.vars.fyndora.production', fyndoraRuntime)

    const config = validateTarget({ targetArg: 'fyndora', dryRun: true }, {})
    expect(config.project).toBe('fyndora')
    expect(config.viteMode).toBe('fyndora')
    expect(config.brand).toBe('Fyndora')
  })

  it('rejects Fyndora pointing at the Flex Store host', () => {
    writeEnv('.env.fyndora', fyndoraFrontend.replace('fyndora.pages.dev', 'flexstore-ivn.pages.dev'))
    writeEnv('.dev.vars.fyndora.production', fyndoraRuntime)

    expect(() => validateTarget({ targetArg: 'fyndora', dryRun: true }, {})).toThrow(
      /VITE_SITE_URL host must be fyndora.pages.dev/,
    )
  })

  it('rejects Fyndora referencing the legacy Cloudflare Pages project', () => {
    writeEnv('.env.fyndora', fyndoraFrontend)
    writeEnv(
      '.dev.vars.fyndora.production',
      `${fyndoraRuntime}\nCLOUDFLARE_PAGES_PROJECT=flexstore`,
    )

    expect(() => validateTarget({ targetArg: 'fyndora', dryRun: true }, {})).toThrow(
      /must not reference another Cloudflare Pages project/,
    )
  })

  it('rejects mismatched target flags', () => {
    writeEnv('.env.fyndora', fyndoraFrontend.replace('VITE_DEPLOYMENT_TARGET=fyndora', 'VITE_DEPLOYMENT_TARGET=flexstore'))
    writeEnv('.dev.vars.fyndora.production', fyndoraRuntime)

    expect(() => validateTarget({ targetArg: 'fyndora', dryRun: true }, {})).toThrow(
      /Deployment target must be fyndora/,
    )
  })

  it('keeps the legacy default target pointing at flexstore', () => {
    writeEnv(
      '.env.production',
      [
        `VITE_SUPABASE_URL=${SUPABASE_URL}`,
        'VITE_SUPABASE_ANON_KEY=public-anon-key',
        'VITE_SITE_URL=https://flexstore-ivn.pages.dev',
      ].join('\n'),
    )
    writeEnv(
      '.dev.vars.production',
      [
        `SUPABASE_URL=${SUPABASE_URL}`,
        'SUPABASE_SERVICE_ROLE_KEY=service-key',
        'SITE_URL=https://flexstore-ivn.pages.dev',
        'IP_HASH_SALT=salt',
      ].join('\n'),
    )

    const config = validateTarget({ targetArg: '', dryRun: true }, {})
    expect(config.project).toBe('flexstore')
    expect(config.viteMode).toBe('production')
    expect(config.brand).toBe('Flex Store')
  })

  it('requires the transition host to keep the flexstore domain project', () => {
    writeEnv(
      '.env.flexstore-transition',
      fyndoraFrontend
        .replace('fyndora.pages.dev', 'flexstore-ivn.pages.dev')
        .replace('VITE_DEPLOYMENT_TARGET=fyndora', 'VITE_DEPLOYMENT_TARGET=flexstore-transition')
        .replace('VITE_DOMAIN_MANAGEMENT_ENABLED=false', 'VITE_DOMAIN_MANAGEMENT_ENABLED=true'),
    )
    writeEnv(
      '.dev.vars.flexstore-transition.production',
      fyndoraRuntime
        .replace('fyndora.pages.dev', 'flexstore-ivn.pages.dev')
        .replace('DEPLOYMENT_TARGET=fyndora', 'DEPLOYMENT_TARGET=flexstore-transition')
        .replace('CUSTOM_DOMAIN_MANAGEMENT_ENABLED=false', 'CUSTOM_DOMAIN_MANAGEMENT_ENABLED=true')
        .replace('CUSTOM_DOMAIN_MANAGEMENT_ENABLED=true', 'CUSTOM_DOMAIN_MANAGEMENT_ENABLED=true\nCLOUDFLARE_PAGES_PROJECT=fyndora'),
    )

    expect(() =>
      validateTarget({ targetArg: 'flexstore-transition', dryRun: true }, {}),
    ).toThrow(/Transition host must keep CLOUDFLARE_PAGES_PROJECT=flexstore/)
  })

  it('detects .env.local brand overrides that are not set in the target env file', () => {
    writeEnv(
      '.env.production',
      [
        `VITE_SUPABASE_URL=${SUPABASE_URL}`,
        'VITE_SUPABASE_ANON_KEY=public-anon-key',
        'VITE_SITE_URL=https://flexstore-ivn.pages.dev',
      ].join('\n'),
    )
    writeEnv(
      '.dev.vars.production',
      [
        `SUPABASE_URL=${SUPABASE_URL}`,
        'SUPABASE_SERVICE_ROLE_KEY=service-key',
        'SITE_URL=https://flexstore-ivn.pages.dev',
        'IP_HASH_SALT=salt',
      ].join('\n'),
    )
    writeEnv('.env.local', 'VITE_BRAND_NAME=Fyndora')

    expect(() => validateTarget({ targetArg: '', dryRun: true }, {})).toThrow(
      /VITE_BRAND_NAME which is not set in .env.production/,
    )
  })

  it('rejects legacy email branding and local read-only mode on Fyndora', () => {
    writeEnv('.env.fyndora', fyndoraFrontend)
    writeEnv(
      '.dev.vars.fyndora.production',
      `${fyndoraRuntime}\nEMAIL_FROM=Flex Store <orders@example.com>`,
    )

    expect(() => validateTarget({ targetArg: 'fyndora', dryRun: true }, {})).toThrow(
      /EMAIL_FROM must not contain legacy platform branding/,
    )

    writeEnv('.dev.vars.fyndora.production', `${fyndoraRuntime}\nLOCAL_READ_ONLY=true`)
    expect(() => validateTarget({ targetArg: 'fyndora', dryRun: true }, {})).toThrow(
      /must not enable LOCAL_READ_ONLY/,
    )
  })

  it('detects .env.local brand description or logo leakage into Fyndora builds', () => {
    writeEnv('.env.fyndora', fyndoraFrontend)
    writeEnv('.dev.vars.fyndora.production', fyndoraRuntime)
    writeEnv('.env.local', 'VITE_BRAND_DESCRIPTION=Legacy description')

    expect(() => validateTarget({ targetArg: 'fyndora', dryRun: true }, {})).toThrow(
      /VITE_BRAND_DESCRIPTION which is not set in .env.fyndora/,
    )
  })
})
