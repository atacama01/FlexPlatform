/**
 * Remove uploaded store images that are no longer referenced by any product
 * or store logo. Dry-run by default; pass --apply to actually delete.
 *
 * Usage:
 *   node scripts/cleanup-orphan-images.mjs
 *   node scripts/cleanup-orphan-images.mjs --apply
 *
 * Credentials are read from the environment, then from .dev.vars.production.
 * Deletion uses the Storage API (not a SQL delete on storage.objects) so the
 * underlying files are removed as well.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@supabase/supabase-js'

const BUCKET = 'store-assets'
const URL_MARKER = `/storage/v1/object/public/${BUCKET}/`

function loadVars() {
  const values = {}
  try {
    const contents = readFileSync(resolve('.dev.vars.production'), 'utf8')
    for (const line of contents.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const separator = trimmed.indexOf('=')
      if (separator < 0) continue
      const key = trimmed.slice(0, separator).trim()
      values[key] = trimmed.slice(separator + 1).trim().replace(/^["']|["']$/g, '')
    }
  } catch {
    // Environment variables alone are enough.
  }
  return values
}

function objectNames(name) {
  const names = [name]
  const slash = name.lastIndexOf('/')
  const filename = name.slice(slash + 1)
  const dot = filename.lastIndexOf('.')
  if (dot > 0 && !filename.slice(0, dot).endsWith('-thumb')) {
    names.push(`${name.slice(0, slash + 1)}${filename.slice(0, dot)}-thumb${filename.slice(dot)}`)
  }
  return names
}

function referencedObjectNames(url) {
  const index = url.indexOf(URL_MARKER)
  if (index === -1) return null
  return objectNames(url.slice(index + URL_MARKER.length).split(/[?#]/)[0])
}

async function main() {
  const apply = process.argv.includes('--apply')
  const vars = loadVars()
  const url = process.env.SUPABASE_URL || vars.SUPABASE_URL
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY || vars.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.')
  }

  const supabase = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const [productsResult, settingsResult] = await Promise.all([
    supabase.from('products').select('image_url, image_urls, landing_image_url'),
    supabase.from('store_settings').select('logo_url'),
  ])
  if (productsResult.error) throw new Error(productsResult.error.message)
  if (settingsResult.error) throw new Error(settingsResult.error.message)

  const referenced = new Set()
  const addUrl = (value) => {
    if (typeof value !== 'string') return
    const names = referencedObjectNames(value)
    if (names) for (const name of names) referenced.add(name)
  }
  for (const product of productsResult.data || []) {
    addUrl(product.image_url)
    addUrl(product.landing_image_url)
    for (const image of product.image_urls || []) addUrl(image)
  }
  for (const settings of settingsResult.data || []) addUrl(settings.logo_url)

  async function listAll(prefix) {
    const found = []
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.storage
        .from(BUCKET)
        .list(prefix, { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } })
      if (error) throw new Error(error.message)
      const batch = data || []
      for (const entry of batch) {
        // Entries without an id are folders, not files.
        if (entry.id) found.push({ ...entry, name: `${prefix}${entry.name}` })
        else found.push(...(await listAll(`${prefix}${entry.name}/`)))
      }
      if (batch.length < 1000) break
    }
    return found
  }

  const objects = await listAll('')
  const orphans = objects.filter((object) => !referenced.has(object.name))
  const bytes = orphans.reduce((total, object) => total + (object.metadata?.size || 0), 0)

  const kept = objects.filter((object) => referenced.has(object.name)).length
  console.log(`${objects.length} objects, ${kept} referenced (including thumbnails)`)
  console.log(`${orphans.length} orphan files (${(bytes / 1024 / 1024).toFixed(2)} MB)`)
  for (const object of orphans) {
    console.log(`  ${object.name} (${object.metadata?.size || 0} bytes)`)
  }

  if (!apply) {
    console.log('\nDry run. Re-run with --apply to delete these files.')
    return
  }
  if (orphans.length === 0) return

  const { error } = await supabase.storage.from(BUCKET).remove(orphans.map((object) => object.name))
  if (error) throw new Error(error.message)
  console.log(`Deleted ${orphans.length} orphan files.`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
