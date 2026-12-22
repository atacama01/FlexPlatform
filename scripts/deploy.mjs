/**
 * Deploy Flex Store to Cloudflare Pages (free tier).
 *
 * Prerequisites (all local and gitignored):
 *   - .env.production  -> VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_SITE_URL
 *   - .dev.vars.production -> SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SITE_URL,
 *                             IP_HASH_SALT, optional Resend settings, and
 *                             optional Cloudflare custom-domain settings
 *   - Cloudflare auth: npx wrangler login
 *
 * Usage:
 *   node scripts/deploy.mjs
 *   PAGES_PROJECT=my-store node scripts/deploy.mjs
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

const project = process.env.PAGES_PROJECT || 'flexstore'
const runtimeFile = process.env.RUNTIME_ENV_FILE || '.dev.vars.production'
const requiredRuntimeKeys = [
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SITE_URL',
  'IP_HASH_SALT',
]

function fail(message) {
  console.error(`\n[deploy] ${message}\n`)
  process.exit(1)
}

function run(command, args) {
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })
  if (result.error) fail(`${command} failed: ${result.error.message}`)
  if (result.status !== 0) fail(`${command} ${args.join(' ')} exited ${result.status}`)
}

if (!existsSync(runtimeFile)) {
  fail(`Missing ${runtimeFile}. Copy .dev.vars.example and fill in production values.`)
}

const runtimeText = readFileSync(runtimeFile, 'utf8')
for (const key of requiredRuntimeKeys) {
  const pattern = new RegExp(`^${key}=(.+)$`, 'm')
  if (!pattern.test(runtimeText)) fail(`${runtimeFile} is missing ${key}`)
}

const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'

console.log(`\n[deploy] Project: ${project}`)
console.log('[deploy] 1/3 Upload runtime secrets')
run(npx, ['wrangler', 'pages', 'secret', 'bulk', runtimeFile, '--project-name', project])

console.log('\n[deploy] 2/3 Build frontend (Vite reads .env.production)')
run(npm, ['run', 'build'])

console.log('\n[deploy] 3/3 Upload to Cloudflare Pages')
run(npx, ['wrangler', 'pages', 'deploy', 'dist', '--project-name', project])

console.log(`\n[deploy] Done. Site URL: ${(runtimeText.match(/^SITE_URL=(.+)$/m) || [])[1] || `https://${project}.pages.dev`}\n`)
