# Supabase setup

Flex Store uses Supabase for PostgreSQL, authentication, and image storage. The seller dashboard is protected by Supabase Auth and row-level security; there is no separate backend for reads.

## 1. Create a project

1. Sign in at <https://supabase.com> and create a free project.
2. Choose a region close to Algeria (for example, `eu-south-1` or `eu-west-3`) to reduce latency.
3. Save the database password somewhere safe.
4. Open **Project Settings → API** and copy:
   - Project URL
   - `anon` public key
   - `service_role` key (server only)

Free projects pause after seven days without activity. They include 500 MB database, 1 GB storage, and 5 GB egress, with no automatic backups.

## 2. Apply migrations

The repository now contains seven migrations in `supabase/migrations`:

| Migration | Contents |
|---|---|
| `0001_initial_schema.sql` | Tables, enums, constraints, indexes. |
| `0002_rls_policies.sql` | RLS policies and `is_seller()`. |
| `0003_functions_triggers.sql` | `create_order`, stock triggers, payment RPCs, profile trigger. |
| `0004_seed_wilayas.sql` | Store row, 58 wilayas with `NULL` fees, store defaults. |
| `0005_storage.sql` | Public `store-assets` bucket and seller-only write policies. |
| `0006_table_grants.sql` | Explicit table-level GRANTs (new Supabase projects no longer grant these by default). |
| `0007_product_images.sql` | `products.image_urls` gallery column (up to six URLs), backfilled from `image_url`. |

### Using the CLI

```bash
supabase login
supabase link --project-ref <your-project-ref>
supabase db push
```

`db push` applies the migrations in order. It does not apply `supabase/seed.sql`, which is local demo data only.

### Using the SQL editor

Open the SQL editor and run each migration file in numeric order. Run them exactly once. The files are not written to be re-runnable from scratch; create a new project if you need a clean slate.

After the migrations, verify:

```sql
select count(*) from public.shipping_rates;   -- 58
select count(*) from public.store_settings;   -- 1
select * from storage.buckets where id = 'store-assets';
```

Migration `0006_table_grants.sql` is required on newer hosted projects. Those projects do not always apply default `GRANT`s to tables created by the migration role, so the RLS policies alone would produce `permission denied` for `anon` and `service_role`. If you applied an older copy of the migrations, run that file once in the SQL editor.

## 3. Create the seller account

1. Go to **Authentication → Users → Add user**.
2. Enter the seller email and a strong password.
3. Enable **Auto Confirm User** so the account can sign in immediately.
4. Run this in the SQL editor, replacing the email:

```sql
update public.profiles
set is_seller = true,
    full_name = coalesce(full_name, 'Store owner')
where id = (
  select id from auth.users where email = 'owner@example.com'
);
```

The `profiles` row is created automatically by a trigger on `auth.users`. If the row is missing, confirm the migrations were applied before the user was created.

### Disable public registration

There is no signup page, but Supabase Auth may still accept signups through the API. Disable them:

- **Authentication → Sign In / Providers → Email**: turn off **Allow new users to sign up**.

Existing users can still sign in. Only accounts with `profiles.is_seller = true` can use the dashboard, and RLS enforces this in the database.

### Password recovery

No recovery UI is included. If the seller loses the password, use **Authentication → Users** in Supabase to send a recovery link or set a new password. Do not add a public reset form without a rate-limit and abuse review.

## 4. Configure the project URL

In **Authentication → URL Configuration**:

- **Site URL**: your public site origin (for example, `https://shop.example.com`).
- **Redirect URLs**: add the same origin and `http://localhost:5173` for local work.

Flex Store uses password sign-in only, so redirects are not part of the normal flow, but keeping them correct avoids confusing Supabase Auth errors later.

## 5. Storage

Migration `0005_storage.sql` creates a public bucket named `store-assets` with a 5 MB limit and JPEG/PNG/WebP only. The dashboard accepts originals up to 20 MB and compresses them in the browser first, so stored copies stay under the bucket limit.

- Product and logo images are uploaded from the dashboard. A product can have up to six images; originals up to 20 MB are resized to at most 2000 px and re-encoded as WebP/JPEG (roughly 2 MB target, 5 MB cap) before upload. The first image is mirrored to `image_url` for existing views.
- Public read access is provided by the bucket's public setting.
- Insert, update, delete, and list operations are restricted to the seller through `public.is_seller()`.
- Images are served from `<project-url>/storage/v1/object/public/store-assets/...`.

The CSP in `public/_headers` allows HTTPS images, so uploaded images and external image URLs both work.

## 6. Local development

Docker must be running.

```bash
npm run db:start
npm run db:reset
npx supabase status
```

`db:reset` applies migrations and then `supabase/seed.sql`. The local seed:

- Sets a home fee for Alger (wilaya 16).
- Enables home delivery and cash on delivery.
- Creates one demo category and one demo product.

It does **not** create a seller account. Create one in Studio at <http://127.0.0.1:54323>, then grant the flag:

```sql
update public.profiles set is_seller = true;
```

Because there is one profile locally, the statement updates that user. In production, always filter by email or user id.

Local services:

| Service | URL |
|---|---|
| API | <http://127.0.0.1:54321> |
| Studio | <http://127.0.0.1:54323> |
| Database | `postgresql://postgres:postgres@127.0.0.1:54322/postgres` |
| Email testing (Mailpit) | <http://127.0.0.1:54324> |

Use the local anon key from `npx supabase status` in `.env.local`, and the local service-role key in `.dev.vars`.

## 7. RLS and function permissions

Summary of the intended access model:

| Object | anon | authenticated seller | service_role |
|---|---|---|---|
| Active products | read | full management | bypass |
| Categories | read | full management | bypass |
| Shipping rates | read | full management | bypass |
| Store settings | read | full management | bypass |
| Payment methods | no access | full management | bypass |
| Orders / order items | no access | read and update | bypass |
| `create_order(jsonb)` | no execute | no execute | execute |
| `get_checkout_flags()` | execute | execute | execute |
| `get_public_payment_page(text)` | execute | execute | execute |
| `regenerate_payment_slug()` | no execute | execute (seller only) | bypass |

The seller can update orders but cannot insert or delete them. Order creation exists only in the trusted function.

### Public payment page

`store_settings.payment_slug` is publicly readable because the frontend needs to build the `/pay/:slug` link. The slug is a random 32-character hex value, not a sequential id. Regenerating it invalidates every old link and QR code immediately.

Payment method rows are never readable through the anon API. The public page calls `get_public_payment_page(slug)`, which returns only the store branding and enabled methods. It returns `null` if the page is disabled or the slug is wrong.

## 8. Backups and maintenance

- Free Supabase projects have no automatic backups. Export the database before risky changes, or upgrade if the store becomes important.
- The free project pauses after seven days of inactivity. Opening the store or dashboard wakes it, but the first request may be slow.
- Keep migrations in version control. Do not edit the production schema by hand without adding a migration.
- Monitor database size. Product images count against storage, not the database.

## 9. Common problems

| Symptom | Check |
|---|---|
| App shows the setup screen | `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are missing; restart Vite after editing `.env.local`. |
| Sign-in works but dashboard is locked | `profiles.is_seller` is not `true` for that user. |
| Checkout says delivery unavailable | No fee is set for the wilaya, or the delivery method is disabled in settings. |
| Manual payment is missing | The public payment page is disabled or no payment method is enabled. |
| Orders fail with a server error | `SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` is missing in the Cloudflare environment. |
| Uploads fail | The user is not a seller, the original is over 20 MB, the compressed copy still exceeds 5 MB, or the MIME type is not JPEG/PNG/WebP. |
| No email arrives | Resend is not configured, the sender domain is not verified, or the recipient is not allowed by the Resend plan. Orders still succeed. |
