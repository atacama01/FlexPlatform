# Flex Store

A single-seller e-commerce storefront for Algeria. Customers browse a catalogue, build a cart, choose a wilaya and delivery method, and place an order with cash on delivery or a manual bank/CCP transfer. The seller manages everything from a protected dashboard.

Built with React, TypeScript, Vite, Tailwind CSS, Supabase, Cloudflare Pages Functions, and Resend. It runs entirely on free tiers.

## What is included

- Public storefront: home page, search, category filter, product detail, cart, checkout, order confirmation.
- Light and dark themes with an explicit header toggle, persisted choice, and system-preference default.
- Checkout: 58 wilayas, per-wilaya home/pickup fees, COD and manual payment, optional customer email, order notes, honeypot spam trap.
- Seller dashboard: overview and readiness checklist, orders with status workflow and private notes, products with up to six image uploads, categories, all 58 shipping rates editable manually or by CSV, payment methods with public page and QR code, store settings.
- Server-side order creation: prices, shipping, stock, store hours, payment availability, and rate limits are re-checked in PostgreSQL. The browser cannot set the final total.
- Secure payment page: one unguessable slug, only enabled methods, copy-to-clipboard account numbers, QR code generated in the browser.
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
| QR codes | `qrcode` (client-side) |
| Tests | Vitest |

No payment gateway is integrated. Payments are cash on delivery or manual transfer confirmed by the seller.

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
│   ├── lib/                    Supabase client, validation, formatting, API, QR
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
| `VITE_SITE_URL` | No | Display-only base URL. QR codes use the current origin. |

### Server (`.dev.vars`, Cloudflare Pages)

| Name | Required | Purpose |
|---|---|---|
| `SUPABASE_URL` | Yes | Supabase project URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-only key used to call `create_order`. Never expose it. |
| `SITE_URL` | Recommended | Public site URL used in dashboard links in emails. |
| `IP_HASH_SALT` | Recommended | Salt for hashing customer IPs for rate limiting. |
| `RESEND_API_KEY` | No | Resend API key. Emails are skipped without it. |
| `EMAIL_FROM` | No | Verified Resend sender, e.g. `Flex Store <orders@example.com>`. |

Seller emails are sent only on Starter and Pro. The recipient is the store's **Settings → Contact & opening → Order notification email**, falling back to the store owner's account email and then the public contact email. Customer confirmations are controlled by the Pro plan flag in the database, not an environment variable.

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

- **RLS everywhere.** Public users can read only active products, categories, shipping rates, and public store settings. Orders and payment methods are private.
- **Order creation is server-only.** `create_order` is executable only by `service_role`. The Cloudflare Function validates the request first, then calls it.
- **Server-side pricing.** Product prices, shipping fees, payment availability, store status, and stock are recalculated inside the transaction. Expected totals from the browser are used only to detect price changes.
- **Idempotency.** Each checkout attempt carries an idempotency key. A retry returns the original order instead of duplicating it.
- **Stock safety.** Products are locked in a deterministic order, stock is reserved on success, and cancellation restores it exactly once.
- **No secrets in the browser.** The service-role key and Resend key exist only in Cloudflare environment variables.
- **Payment page isolation.** The public payment page is a sanitized `security definer` RPC. It returns nothing for a disabled page or wrong slug and never exposes disabled methods.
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

The application is complete and verified for local use. The local verification run on 22 November 2026 passed:

- 24/24 unit tests, the TypeScript build, and the production build (lint has advisory warnings only).
- 29/29 database, RLS, and order-function smoke checks.
- 29/29 checks through the live Cloudflare Pages Function.
- HTTP routing, SPA fallback, and security-header probes.
- A browser-driven seller login, dashboard, cart, checkout, order, stock, and cancellation flow.
- QR rendering and PNG download, plus enabled/disabled public payment-page behavior.

See [Testing](docs/testing.md) for commands, results, and known gaps. Local Supabase runs with unused services and public signup disabled; recreate the seller account from Studio after `db:reset`.

Production is deployed at **https://flexstore-ivn.pages.dev** using the free Cloudflare Pages + Supabase tiers. See the [deployment runbook](docs/deployment-runbook.md) for configuration and redeploy steps. Real Resend email delivery is optional and not configured; orders still work without it.
