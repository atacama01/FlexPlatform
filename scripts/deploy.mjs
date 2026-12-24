/**
 * Deploy this codebase to Cloudflare Pages (free tier).
 *
 * Targets:
 *   flexstore (default)      -> existing Flex Store project/config, unchanged defaults
 *   fyndora                  -> new Fyndora project (custom domains disabled)
 *   flexstore-transition     -> Fyndora-branded build on existing flexstore project
 *                               (sole custom-domain owner during transition)
 *
 * Prerequisites (all local and gitignored):
 *   - target-specific Vite env file and .dev.vars file
 *   - Cloudflare auth: npx wrangler login
 *
 * Usage:
 *   node scripts/deploy.mjs
 *   node scripts/deploy.mjs --target fyndora
 *   node scripts/deploy.mjs --target flexstore-transition
 *   node scripts/deploy.mjs --target fyndora --dry-run
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const TARGETS = {
  flexstore: {
    project: 'flexstore',
    viteMode: 'production',
    envFile: '.env.production',
    runtimeFile: '.dev.vars.production',
    host: 'flexstore-ivn.pages.dev',
    brand: 'Flex Store',
    deploymentTarget: undefined,
    domainEnabled: undefined,
    fyndoraTarget: false,
  },
  fyndora: {
    project: 'fyndora',
    viteMode: 'fyndora',
    envFile: '.env.fyndora',
    runtimeFile: '.dev.vars.fyndora.production',
    host: 'fyndora.pages.dev',
    brand: 'Fyndora',
    deploymentTarget: 'fyndora',
    domainEnabled: 'false',
    fyndoraTarget: true,
  },
  'flexstore-transition': {
    project: 'flexstore',
    viteMode: 'flexstore-transition',
    envFile: '.env.flexstore-transition',
    runtimeFile: '.dev.vars.flexstore-transition.production',
    host: 'flexstore-ivn.pages.dev',
    brand: 'Fyndora',
    deploymentTarget: 'flexstore-transition',
    domainEnabled: 'true',
    fyndoraTarget: true,
  },
}

const FRONTEND_KEYS = [
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_ANON_KEY',
  'VITE_SITE_URL',
]
const RUNTIME_KEYS = [
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SITE_URL',
  'IP_HASH_SALT',
]
const BRAND_FRONTEND_KEYS = [
  'VITE_BRAND_NAME',
  'VITE_DEPLOYMENT_TARGET',
  'VITE_DOMAIN_MANAGEMENT_ENABLED',
]
const BRAND_RUNTIME_KEYS = [
  'BRAND_NAME',
  'DEPLOYMENT_TARGET',
  'CUSTOM_DOMAIN_MANAGEMENT_ENABLED',
]

function fail(message) {
  throw new Error(`[deploy] ${message}`)
}

function run(command, args) {
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })
  if (result.error) fail(`${command} failed: ${result.error.message}`)
  if (result.status !== 0) fail(`${command} ${args.join(' ')} exited ${result.status}`)
}

function parseArgs(argv) {
  let targetArg = ''
  let dryRun = false
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--target') {
      targetArg = argv[i + 1] || ''
      i += 1
    } else if (arg.startsWith('--target=')) {
      targetArg = arg.slice('--target='.length)
    } else if (arg === '--dry-run') {
      dryRun = true
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: node scripts/deploy.mjs [--target flexstore|fyndora|flexstore-transition] [--dry-run]',
      )
      process.exit(0)
    } else {
      fail(`Unknown argument: ${arg}`)
    }
  }
  return { targetArg, dryRun }
}

function parseEnv(text) {
  const entries = {}
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const match = /^(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/.exec(line)
    if (!match) continue
    entries[match[1]] = match[2].trim().replace(/^["']|["']$/g, '')
  }
  return entries
}

function readEnvFile(filename, label) {
  if (!existsSync(filename)) {
    fail(`Missing ${filename} (${label}). Copy the matching example file and fill in values.`)
  }
  return parseEnv(readFileSync(filename, 'utf8'))
}

function requireKeys(entries, keys, filename) {
  for (const key of keys) {
    if (!entries[key]) fail(`${filename} is missing ${key}`)
  }
}

function hostnameOf(value, label) {
  try {
    return new URL(value).hostname.toLowerCase().replace(/\.$/, '')
  } catch {
    fail(`${label} is not a valid URL`)
  }
}

function assertExpectedHost(value, expected, label) {
  const host = hostnameOf(value, label)
  if (host !== expected) {
    fail(`${label} host must be ${expected} for this target`)
  }
}

export function validateTarget(args, env = process.env) {
  const { targetArg, dryRun } = args
  const explicitTarget = Boolean(targetArg)
  const targetName = targetArg || env.PAGES_PROJECT || 'flexstore'
  const preset = TARGETS[targetName]

  if (!preset) {
    fail(`Unknown target "${targetName}". Use one of: ${Object.keys(TARGETS).join(', ')}.`)
  }

  const project = explicitTarget
    ? preset.project
    : env.PAGES_PROJECT || preset.project
  if (explicitTarget && env.PAGES_PROJECT && env.PAGES_PROJECT !== preset.project) {
    fail(`PAGES_PROJECT (${env.PAGES_PROJECT}) conflicts with --target ${targetName}.`)
  }

  const runtimeFile = env.RUNTIME_ENV_FILE || preset.runtimeFile
  const frontend = readEnvFile(preset.envFile, `${targetName} frontend config`)
  const runtime = readEnvFile(runtimeFile, `${targetName} runtime config`)

  requireKeys(frontend, FRONTEND_KEYS, preset.envFile)
  requireKeys(runtime, RUNTIME_KEYS, runtimeFile)

  if (preset.fyndoraTarget) {
    requireKeys(frontend, BRAND_FRONTEND_KEYS, preset.envFile)
    requireKeys(runtime, BRAND_RUNTIME_KEYS, runtimeFile)
  }

  // Host and origin consistency. A custom legacy PAGES_PROJECT override uses
  // its configured SITE_URL host but still requires frontend/runtime agreement.
  const expectedHost = !explicitTarget && env.PAGES_PROJECT ? null : preset.host
  if (expectedHost) {
    assertExpectedHost(frontend.VITE_SITE_URL, expectedHost, `${preset.envFile} VITE_SITE_URL`)
    assertExpectedHost(runtime.SITE_URL, expectedHost, `${runtimeFile} SITE_URL`)
    if (runtime.CLOUDFLARE_PAGES_HOST) {
      assertExpectedHost(
        `https://${runtime.CLOUDFLARE_PAGES_HOST}`,
        expectedHost,
        `${runtimeFile} CLOUDFLARE_PAGES_HOST`,
      )
    }
  } else {
    const customHost = hostnameOf(runtime.SITE_URL, `${runtimeFile} SITE_URL`)
    assertExpectedHost(frontend.VITE_SITE_URL, customHost, `${preset.envFile} VITE_SITE_URL`)
  }

  const supabaseFrontendHost = hostnameOf(
    frontend.VITE_SUPABASE_URL,
    `${preset.envFile} VITE_SUPABASE_URL`,
  )
  const supabaseRuntimeHost = hostnameOf(
    runtime.SUPABASE_URL,
    `${runtimeFile} SUPABASE_URL`,
  )
  if (supabaseFrontendHost !== supabaseRuntimeHost) {
    fail('Frontend and runtime Supabase URLs do not match.')
  }

  if (preset.fyndoraTarget) {
    if (frontend.VITE_BRAND_NAME !== preset.brand || runtime.BRAND_NAME !== preset.brand) {
      fail(`Brand must be ${preset.brand} in both frontend and runtime config.`)
    }
    if (
      frontend.VITE_DEPLOYMENT_TARGET !== preset.deploymentTarget ||
      runtime.DEPLOYMENT_TARGET !== preset.deploymentTarget
    ) {
      fail(`Deployment target must be ${preset.deploymentTarget} in both configs.`)
    }
    if (
      frontend.VITE_DOMAIN_MANAGEMENT_ENABLED !== preset.domainEnabled ||
      runtime.CUSTOM_DOMAIN_MANAGEMENT_ENABLED !== preset.domainEnabled
    ) {
      fail(`Domain management flag must be ${preset.domainEnabled} in both configs.`)
    }
  }

  // Never allow domain credentials on Fyndora to point at the legacy project.
  if (targetName === 'fyndora' && runtime.CLOUDFLARE_PAGES_PROJECT) {
    if (runtime.CLOUDFLARE_PAGES_PROJECT !== 'fyndora') {
      fail('Fyndora config must not reference another Cloudflare Pages project.')
    }
    console.log('[deploy] Warning: Fyndora custom-domain API stays disabled by server guard.')
  }
  if (
    targetName === 'flexstore-transition' &&
    runtime.CLOUDFLARE_PAGES_PROJECT &&
    runtime.CLOUDFLARE_PAGES_PROJECT !== 'flexstore'
  ) {
    fail('Transition host must keep CLOUDFLARE_PAGES_PROJECT=flexstore.')
  }

  // Fyndora builds and emails must never carry legacy platform branding, and
  // the local read-only safeguard must never ship in a production runtime file.
  if (preset.fyndoraTarget) {
    if (runtime.EMAIL_FROM && /flex\s*store|flexstore/i.test(runtime.EMAIL_FROM)) {
      fail(`${runtimeFile} EMAIL_FROM must not contain legacy platform branding.`)
    }
    if (runtime.LOCAL_READ_ONLY?.trim().toLowerCase() === 'true') {
      fail(`${runtimeFile} must not enable LOCAL_READ_ONLY in a deployed environment.`)
    }
  }

  // Vite can load .env.local in addition to mode-specific files. Ensure any
  // brand/target keys present there are explicitly overridden by this target.
  if (existsSync('.env.local')) {
    const local = parseEnv(readFileSync('.env.local', 'utf8'))
    const managedKeys = [
      ...BRAND_FRONTEND_KEYS,
      ...FRONTEND_KEYS,
      ...(preset.fyndoraTarget
        ? ['VITE_BRAND_DESCRIPTION', 'VITE_BRAND_LOGO', 'VITE_SUPPORT_EMAIL', 'VITE_UPGRADE_WHATSAPP']
        : []),
    ]
    for (const key of managedKeys) {
      if (local[key] && !frontend[key]) {
        fail(`.env.local defines ${key} which is not set in ${preset.envFile}.`)
      }
    }
  }

  return {
    project,
    viteMode: preset.viteMode,
    runtimeFile,
    envFile: preset.envFile,
    brand: frontend.VITE_BRAND_NAME || preset.brand,
    siteUrl: runtime.SITE_URL,
    dryRun,
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = parseArgs(process.argv.slice(2))
    const config = validateTarget(args)

    console.log(`\n[deploy] Target check passed`)
    console.log(`[deploy] Project: ${config.project}`)
    console.log(`[deploy] Vite mode: ${config.viteMode} (${config.envFile})`)
    console.log(`[deploy] Runtime file: ${config.runtimeFile}`)
    console.log(`[deploy] Brand: ${config.brand}`)
    console.log(`[deploy] Site URL: ${config.siteUrl}`)

    if (config.dryRun) {
      console.log('[deploy] Dry run only; nothing uploaded.\n')
      process.exit(0)
    }

    const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'
    const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'

    console.log('[deploy] 1/3 Upload runtime secrets')
    run(npx, ['wrangler', 'pages', 'secret', 'bulk', config.runtimeFile, '--project-name', config.project])

    console.log(`\n[deploy] 2/3 Build frontend (${config.viteMode} mode)`)
    run(npm, ['run', 'build', '--', '--mode', config.viteMode])

    console.log('\n[deploy] 3/3 Upload to Cloudflare Pages')
    run(npx, ['wrangler', 'pages', 'deploy', 'dist', '--project-name', config.project])

    console.log(`\n[deploy] Done. Site URL: ${config.siteUrl}\n`)
  } catch (error) {
    console.error(`\n${error instanceof Error ? error.message : String(error)}\n`)
    process.exit(1)
  }
}
