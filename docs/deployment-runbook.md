# Production deployment runbook (free tier)

This is the exact path used to put Flex Store online with **no paid services**:

- **Cloudflare Pages** — global CDN, free `*.pages.dev` HTTPS domain, free Functions for `POST /api/orders`.
- **Supabase free project** — Postgres, Auth, Storage.
- **Resend free tier** — optional order emails.

Direct Wrangler upload is used instead of Git integration because it is the fastest path and needs no GitHub account. Static assets are cached immutably by `public/_headers`, so repeat visits are fast.

## 1. One-time account setup

### Supabase

1. Sign in at <https://supabase.com/dashboard> and create a **new project** (free plan).
2. Choose a region close to Algeria: `eu-west-3` (Paris) or `eu-south-1` (Milan).
3. Save the **database password** — it is needed to apply migrations.
4. Once the project is ready, open **Project Settings → API** and copy:
   - **Project URL** (`https://<ref>.supabase.co`)
   - **anon public** key
   - **service_role** key (secret; server-side only)
5. Apply all migrations in `supabase/migrations` in numeric order (including `0021_cod_only_checkout.sql`), create the seller user, and grant `is_seller`. See [supabase-setup.md](supabase-setup.md) sections 2–4.

### Cloudflare

1. Create a free account at <https://dash.cloudflare.com/sign-up>.
2. In a terminal in this folder, run:

   ```bash
   npx wrangler login
   ```

   Approve the browser prompt. Confirm with `npx wrangler whoami`.

## 2. Local production config (gitignored)

Copy the examples and fill in the hosted values:

```bash
Copy-Item .env.example .env.production
Copy-Item .dev.vars.example .dev.vars.production
```

`.env.production` (read by Vite at build time):

```dotenv
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon public key>
VITE_SITE_URL=https://flexstore-ivn.pages.dev
```

`.dev.vars.production` (uploaded as Pages runtime secrets):

```dotenv
SUPABASE_URL=https://<ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service role key>
SITE_URL=https://flexstore-ivn.pages.dev
IP_HASH_SALT=<long random string>
# Optional email settings:
RESEND_API_KEY=
EMAIL_FROM=
# Optional seller custom domains (Pages Write + Pages Read token):
CLOUDFLARE_API_TOKEN=
CLOUDFLARE_ACCOUNT_ID=
CLOUDFLARE_PAGES_PROJECT=flexstore
CLOUDFLARE_PAGES_HOST=flexstore-ivn.pages.dev
```

Both files are ignored by `.gitignore`. Never commit them.

## 3. Deploy

```bash
node scripts/deploy.mjs
```

The script uploads runtime secrets, builds with the production Vite variables, and deploys `dist`. This deployment is live at **https://flexstore-ivn.pages.dev** (Cloudflare added a suffix because `flexstore` was already taken). The production config files contain this exact URL; keep them in sync with the real deployment address.

To use a different project name:

```bash
$env:PAGES_PROJECT = 'my-store'
node scripts/deploy.mjs
```

## 4. Post-deploy verification

1. Open `https://flexstore-ivn.pages.dev` — the storefront should load with live products.
2. Visit `/admin/login` and sign in with the seller account. Toggle **عربي/EN** and confirm the dashboard switches between English LTR and Arabic RTL without layout overflow.
3. Place a test order through checkout: the only payment option must be pay on delivery, and the order must appear in **Orders** with `COD`.
4. Confirm `/admin/payments` and `/pay/<slug>` are no longer active routes.
5. Open a deep link such as `/admin/orders/<id>` and refresh — it must not 404 (`public/_redirects`).
6. Check the browser console and the Pages function logs for errors.

## 5. Redeploying after changes

1. Run `npm run typecheck`, `npm test`, and `npm run lint`.
2. Run `node scripts/deploy.mjs` again.
3. If Supabase keys or `SITE_URL` changed, update both local env files first.

## 6. Costs and caveats

- All of the above are free. Cloudflare Pages does not charge for this traffic level.
- Supabase free projects pause after seven days of inactivity; the first visit after a pause can be slow.
- Resend's free tier requires a verified sender domain for production sending; order creation works without email.
- Seller custom domains are optional. They require the Cloudflare runtime variables above; without them, the Domain tab reports that custom domains are not configured. Do not put Cloudflare credentials in `VITE_` variables.
