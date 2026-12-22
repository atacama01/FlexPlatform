# Flex Store

A single-seller e-commerce storefront for Algeria. Customers browse a catalogue, build a cart, choose a wilaya and delivery method, and place an order with pay on delivery. The seller manages everything from a protected bilingual dashboard.

Built with React, TypeScript, Vite, Tailwind CSS, Supabase, Cloudflare Pages Functions, and Resend. It runs entirely on free tiers.

## What is included

- Public storefront: home page, search, category filter, product detail, cart, checkout, order confirmation.
- Light and dark themes with an explicit header toggle, persisted choice, and system-preference default.
- Checkout: 58 wilayas, per-wilaya home/pickup fees, pay on delivery only, optional customer email, order notes, honeypot spam trap.
- Seller dashboard: Arabic/English switch with RTL layout in Arabic, overview and readiness checklist, orders with status workflow and private notes, products with up to six image uploads, categories, all 58 shipping rates editable manually or by CSV, store settings.
- Server-side order creation: prices, shipping, stock, store hours, pay-on-delivery enforcement, and rate limits are re-checked in PostgreSQL. The browser cannot set the final total.
- Starter/Pro custom subdomains: one verified CNAME per store; unknown, failed, inactive, and detached hostnames never resolve to a storefront.
- Email notifications: seller notification and optional customer confirmation through Resend. Email failure never fails an order.

## Technology

| Layer | Choice |
|---|---|
| UI | React 19, TypeScript, Vite, Tailwind CSS v4 |
| Routing | React Router |
| Validation | Zod (server + forms) |
| Database/Auth/Storage | Supabase (PostgreSQL, RLS, Auth, Storage) |
| Order endpoint | Cloudflare Pages Functions |
| Transactional email | Resend |
| Tests | Vitest |

No payment gateway is integrated. Payment is pay on delivery only. Historical manual-payment records remain in the database for old orders, but no new manual payment is offered or accepted.

## Project structure

```
.
├── docs/                       Setup, testing, features and limitations
├── functions/
│   ├── api/orders.ts           POST /api/orders
│   └── _lib/                   Server validation, email templates, types
├── public/                     Favicon, security headers, SPA redirects
├── src/
│   ├── components/             UI primitives, store components, dashboard components
│   ├── context/                Auth, cart, toast, store settings
│   ├── hooks/                  Async data, debounce, document title
│   ├── layouts/                Storefront and dashboard shells
│   ├── lib/                    Supabase client, validation, formatting, API, domains
│   ├── pages/
│   │   ├── admin/              Login and seller dashboard pages
│   │   └── store/              Public pages
│   └── types/                  Shared domain types
├── supabase/
│   ├── config.toml             Local Supabase configuration
│   ├── migrations/             Schema, RLS, functions, seeds, storage
│   └── seed.sql               Local-only demo data
├── .env.example                Browser environment template
├── .dev.vars.example           Server environment template
└── README.md
```

## Quick start (local)

### 1. Prerequisites

- Node.js 20+ and npm
- Docker Desktop (for local Supabase)
- Supabase CLI (`npm install -D supabase`, or see the setup guide)

### 2. Install dependencies

```bash
npm install
```

### 3. Start the local database

```bash
npm run db:start
npm run db:reset
```

`db:reset` applies every migration and the local `seed.sql`. The local stack prints an API URL and keys. You can also run:

```bash
npx supabase status
```

### 4. Configure the browser

Copy `.env.example` to `.env.local` and fill in the local values:

```
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_ANON_KEY=<local anon key>
```

The anon key is public by design. Never put a service-role key in a `VITE_` variable.

### 5. Configure the order endpoint

Copy `.dev.vars.example` to `.dev.vars`:

```
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_SERVICE_ROLE_KEY=<local service_role key>
SITE_URL=http://localhost:5173
IP_HASH_SALT=<any long random string>
```

Use the URL where the storefront runs: `http://localhost:5173` with Vite, or `http://localhost:8788` when serving only the Wrangler preview. Resend can stay empty locally; emails are skipped.

### 6. Create the seller account

1. Open Supabase Studio at <http://127.0.0.1:54323>.
2. Go to **Authentication → Users → Add user**. Use an email and password and enable **Auto Confirm User**.
3. In **Table editor → profiles**, set `is_seller = true` for that user.
4. Sign in at <http://localhost:5173/admin/login>.

There is no public registration. The seller flag is never granted automatically.

### 7. Run the app

The storefront and dashboard run on Vite, while `/api/orders` is served by Wrangler. Use two terminals:

```bash
# Terminal 1: build once and serve the Pages Functions + built assets
npm run build
npm run dev:functions

# Terminal 2: Vite dev server with /api proxied to Wrangler
npm run dev
```

Open <http://localhost:5173>. Vite proxies `/api` to `http://127.0.0.1:8788`.

For a production-like preview without Vite, open <http://localhost:8788> after `npm run build && npm run dev:functions`.

## Environment variables

### Browser (`.env.local`, Vite)

| Name | Required | Purpose |
|---|---|---|
| `VITE_SUPABASE_URL` | Yes | Supabase project URL. |
| `VITE_SUPABASE_ANON_KEY` | Yes | Public anon key. Protected by RLS. |
| `VITE_SITE_URL` | No | Display-only base URL. Runtime links use the platform origin. |

### Server (`.dev.vars`, Cloudflare Pages)

| Name | Required | Purpose |
|---|---|---|
| `SUPABASE_URL` | Yes | Supabase project URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-only key used to call `create_order`. Never expose it. |
| `SITE_URL` | Recommended | Public site URL used in dashboard links in emails. |
| `IP_HASH_SALT` | Recommended | Salt for hashing customer IPs for rate limiting. |
| `RESEND_API_KEY` | No | Resend API key. Emails are skipped without it. |
| `EMAIL_FROM` | No | Verified Resend sender, e.g. `Flex Store <orders@example.com>`. |
| `CLOUDFLARE_API_TOKEN` | Custom domains | Server-only Cloudflare API token with Pages Write and Pages Read. |
| `CLOUDFLARE_ACCOUNT_ID` | Custom domains | Cloudflare account ID. |
| `CLOUDFLARE_PAGES_PROJECT` | Custom domains | Pages project name that serves the storefront. |
| `CLOUDFLARE_PAGES_HOST` | No | Hostname sellers point their CNAME to; defaults to `SITE_URL`. |

Seller emails are sent only on Starter and Pro. The recipient is the store's **Settings → Contact & opening → Order notification email**, falling back to the store owner's account email and then the public contact email. Customer confirmations are controlled by the Pro plan flag in the database, not an environment variable.

Starter and Pro sellers can connect one custom subdomain in **Settings → Domain**. The hostname must be a subdomain that the seller owns; add a CNAME record to `CLOUDFLARE_PAGES_HOST`, then refresh the status until Cloudflare reports it active. Custom domains are stored in Supabase, verified server-side, and only active domains resolve to a store. The seller dashboard and order emails always use the original platform domain.

## Scripts

| Script | Description |
|---|---|
| `npm run dev` | Vite development server. |
| `npm run build` | Type-check and build the production bundle. |
| `npm run preview` | Preview the built frontend. |
| `npm run typecheck` | Type-check frontend, config, and Functions. |
| `npm test` | Run unit tests once. |
| `npm run test:watch` | Run unit tests in watch mode. |
| `npm run lint` | Run oxlint. |
| `npm run dev:functions` | Serve `dist` and Cloudflare Functions with Wrangler. |
| `npm run smoke` | Run the backend smoke test against local Supabase. |
| `npm run db:start` | Start local Supabase. |
| `npm run db:stop` | Stop local Supabase. |
| `npm run db:reset` | Re-apply migrations and local seed. |
| `npm run db:status` | Show local API URLs and keys. |
| `npm run db:push` | Push migrations to a linked remote project. |

The database scripts use the Supabase CLI on `PATH`, then `npx supabase`. If you placed a standalone CLI in `tools/supabase`, that binary is used first. The `tools/` directory is ignored by Git.

## Security model

- **RLS everywhere.** Public users can read only active products, categories, shipping rates, and public store settings. Orders and legacy payment methods are private.
- **Order creation is server-only.** `create_order` is executable only by `service_role`. The Cloudflare Function validates the request first, then calls it.
- **Server-side pricing.** Product prices, shipping fees, pay-on-delivery enforcement, store status, and stock are recalculated inside the transaction. Expected totals from the browser are used only to detect price changes.
- **Idempotency.** Each checkout attempt carries an idempotency key. A retry returns the original order instead of duplicating it.
- **Stock safety.** Products are locked in a deterministic order, stock is reserved on success, and cancellation restores it exactly once.
- **No secrets in the browser.** The service-role key, Resend key, and Cloudflare token exist only in Cloudflare environment variables.
- **Custom-domain isolation.** Only verified, active domain mappings resolve to a storefront; unknown, failed, inactive, and detached hostnames are rejected before reaching store data.
- **Spam controls.** Hidden honeypot field, request size limit, phone/field validation, and an IP-hash rate limit (10 orders per 15 minutes per hash).
- **Headers.** `public/_headers` sets CSP, `X-Frame-Options`, `Referrer-Policy`, and related headers.

## Documentation

- [Supabase setup](docs/supabase-setup.md)
- [Cloudflare Pages setup](docs/cloudflare-setup.md)
- [Production deployment runbook (free tier)](docs/deployment-runbook.md)
- [Email setup (Resend)](docs/email-setup.md)
- [Testing](docs/testing.md)
- [Features and limitations](docs/features-and-limitations.md)

## Status

The storefront and seller dashboard are deployed at **https://flexstore-ivn.pages.dev**. The current MVP uses pay-on-delivery only; the earlier public payment-page and QR checks recorded in [Testing](docs/testing.md) describe removed features.

Local Supabase runs with unused services and public signup disabled; recreate the seller account from Studio after `db:reset`. After the pay-on-delivery and bilingual-admin changes, run `npm run typecheck`, `npm test`, `npm run lint`, and `npm run build` before redeploying.

Production is deployed at **https://flexstore-ivn.pages.dev** using the free Cloudflare Pages + Supabase tiers. See the [deployment runbook](docs/deployment-runbook.md) for configuration and redeploy steps. Real Resend email delivery is optional and not configured; orders still work without it.
