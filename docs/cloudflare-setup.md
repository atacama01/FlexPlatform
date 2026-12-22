# Cloudflare Pages setup

Cloudflare Pages hosts the Vite frontend and the single server endpoint, `POST /api/orders`, via Pages Functions. Everything else talks directly to Supabase with the anon key and RLS.

## 1. Build settings

| Setting | Value |
|---|---|
| Framework preset | Vite |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Node version | 20 or newer (set `NODE_VERSION=20` if needed) |

The build runs `tsc -b && vite build`, so type errors stop the deployment.

## 2. Environment variables

Add these under **Pages → Settings → Environment variables** for both Production and Preview as appropriate.

### Build-time (plain text is fine)

| Name | Value |
|---|---|
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon public key |

These values are compiled into the browser bundle. They are public by design. Never add a service-role key with a `VITE_` prefix.

### Runtime secrets (encrypt)

| Name | Value |
|---|---|
| `SUPABASE_URL` | Same project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role key (secret) |
| `SITE_URL` | `https://your-domain.example` (no trailing slash) |
| `IP_HASH_SALT` | A long random string |
| `RESEND_API_KEY` | Optional Resend key |
| `EMAIL_FROM` | Optional verified sender, e.g. `Flex Store <orders@example.com>` |

Order emails are per store: Starter and Pro only, sent to the store's notification email (or owner / contact email as fallbacks). Customer confirmations are Pro-only and controlled by the plan flag in the database.

`SUPABASE_SERVICE_ROLE_KEY` is available only to Functions. If it is missing, `/api/orders` returns HTTP 503 and no order is created.

## 3. Functions

The endpoint lives at `functions/api/orders.ts`, which Cloudflare maps to `POST /api/orders`.

Responsibilities:

- Reject non-POST requests and non-JSON content.
- Enforce a 64 KB body limit.
- Validate the payload with Zod.
- Reject a filled honeypot field.
- Hash the client IP for rate limiting.
- Call the `create_order` RPC with the service-role key.
- Map database result codes to HTTP statuses.
- Send emails with `waitUntil`, so order responses do not wait for Resend.

The other API route group is `GET/POST/DELETE /api/domains` for Starter/Pro custom subdomains. The storefront reads products, shipping rates, and settings directly from Supabase. Orders and legacy payment methods are protected by RLS.

## 4. Headers and SPA routing

Two files in `public/` are copied into `dist/`:

- `_headers`: CSP, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `X-Content-Type-Options`, and immutable caching for `/assets/*`.
- `_redirects`: sends unknown paths to `index.html` for React Router.

The CSP `script-src` includes a SHA-256 hash for the inline no-flash theme script in `index.html`. If that script is edited, regenerate the hash (for example with `node -e "...sha256..."` against the built `dist/index.html`) and update `public/_headers`, or the theme script will be blocked in production and dark mode will flash on load.

The CSP allows:

- Supabase HTTPS and WebSocket connections.
- HTTPS images (for image URLs and Supabase Storage).
- `data:` images (browser-side product image previews).
- Inline styles, which Tailwind and the UI rely on.

If you add another external service, update `connect-src` or `img-src` in `public/_headers` in the same change.

## 5. Deploy with Git

1. Push the repository to GitHub (or GitLab).
2. In Cloudflare Pages, choose **Create a project → Connect to Git**.
3. Select the repository.
4. Use the build settings above.
5. Add the environment variables before the first build.
6. Deploy.

Every push to the production branch redeploys. Pull requests can create preview deployments if preview variables are also configured.

## 6. Deploy with Wrangler (alternative)

For a direct upload without Git integration:

```bash
npm run build
npx wrangler pages deploy dist --project-name flexstore
```

Create the Pages project first and set the environment variables in the dashboard. Wrangler can also manage secrets:

```bash
npx wrangler pages secret put SUPABASE_SERVICE_ROLE_KEY --project-name flexstore
```

Do not commit `.dev.vars` or `.wrangler/`.

## 7. Seller custom domains

Starter and Pro sellers add a CNAME subdomain from **Settings → Domain**. The app calls `/api/domains`, which verifies the hostname with Cloudflare before marking it active. Free stores cannot attach a domain; detached, pending, failed, and inactive hostnames never resolve to a storefront.

The Pages project still needs `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_PAGES_PROJECT`, and optional `CLOUDFLARE_PAGES_HOST` as server-only secrets. The seller dashboard and order emails always use the original platform domain.

## 8. Free-tier limits

Cloudflare Pages Functions on the free plan allow roughly 100,000 function requests per day and 10 ms CPU per invocation. The order endpoint does one Supabase RPC and schedules email asynchronously, so it stays far below the CPU limit for a small store.

Static asset requests do not consume function requests. The storefront reads do not hit Cloudflare Functions at all.

## 9. Troubleshooting

| Symptom | Check |
|---|---|
| `404` on `/admin/orders/...` after refresh | `_redirects` is missing from `dist`; confirm it is in `public/`. |
| `405` / `415` on checkout | The request must be `POST` with `Content-Type: application/json`. |
| HTTP 503 `SERVER_NOT_CONFIGURED` | Runtime secrets are missing for the current environment. |
| HTTP 400 on every order | Check the Function logs for validation details; do not log full customer payloads. |
| Email never arrives | See [email setup](email-setup.md). Orders still work. |
| CORS error in the browser | The storefront should call `/api/orders` on the same origin. Do not call the Supabase RPC from the browser. |
| "Blocked by CSP" for an image | Add the image host to `img-src` in `public/_headers`. |
| Checkout works locally but not in production | Build-time VITE variables were added after the build; redeploy. |
