import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import type { Plugin } from 'vite'

const DEFAULT_BRAND_NAME = 'Flex Store'
const DEFAULT_BRAND_DESCRIPTION =
  'Flex Store — a small, personal online store with simple local delivery across Algeria.'

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

/**
 * Inject build-time platform branding into index.html without touching the
 * inline theme script (its hash is pinned in public/_headers CSP).
 */
function brandHtmlPlugin(env: Record<string, string>): Plugin {
  return {
    name: 'brand-html-metadata',
    transformIndexHtml(html) {
      const brandName = env.VITE_BRAND_NAME?.trim() || DEFAULT_BRAND_NAME
      const description =
        env.VITE_BRAND_DESCRIPTION?.trim() || DEFAULT_BRAND_DESCRIPTION
      return html
        .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(brandName)}</title>`)
        .replace(
          /<meta\s+name="description"\s+content="[^"]*"\s*\/>/,
          `<meta name="description" content="${escapeHtml(description)}" />`,
        )
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [brandHtmlPlugin(loadEnv(mode, process.cwd(), 'VITE_')), react(), tailwindcss()],
  server: {
    proxy: {
      // Optional: lets `npm run dev` talk to a locally running
      // `wrangler pages dev` instance serving the /api Functions.
      '/api': {
        target: 'http://127.0.0.1:8788',
        changeOrigin: true,
      },
    },
  },
}))
