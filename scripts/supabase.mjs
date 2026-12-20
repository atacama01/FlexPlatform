import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const args = process.argv.slice(2)

function tryRun(command, commandArgs) {
  const result = spawnSync(command, commandArgs, {
    stdio: 'inherit',
    // .cmd shims require a shell on Windows; native executables do not.
    shell: process.platform === 'win32' && command.endsWith('.cmd'),
  })
  if (result.error?.code === 'ENOENT') return false
  process.exit(result.status ?? 1)
}

// A standalone CLI can be placed in tools/supabase for offline or restricted
// environments. Otherwise use the CLI on PATH, then fall back to npx.
const local = join(
  process.cwd(),
  'tools',
  'supabase',
  process.platform === 'win32' ? 'supabase.exe' : 'supabase',
)

if (existsSync(local)) {
  tryRun(local, args)
}

if (tryRun(process.platform === 'win32' ? 'supabase.exe' : 'supabase', args) === false) {
  tryRun(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['supabase', ...args],
  )
}
