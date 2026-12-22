# Testing

This document records how Flex Store is tested and the results of the verification runs on **22–26 November 2026**. The 26 November run includes the hosted Supabase project and the live Cloudflare Pages deployment.

> **MVP update:** the payment-page and QR-code rows below describe earlier verification of features that are now removed from the active app. Checkout is pay-on-delivery only; the server rejects `MANUAL` orders; the seller dashboard is EN/AR with RTL in Arabic. Those later changes require a fresh verification pass.

## Test environment

| Component | Version / address |
|---|---|
| Node.js | 24.21.0 |
| Docker Desktop | 29.8.2 |
| Supabase CLI | 3.2.0 (standalone binary in `tools/supabase`) |
| Supabase API | `http://127.0.0.1:54321` |
| Supabase Studio | `http://127.0.0.1:54323` |
| Vite dev server | `http://127.0.0.1:5173` |
| Wrangler Pages dev | `http://127.0.0.1:8788` |
| Browser used | Microsoft Edge 158.0.4370.33 (headless, desktop viewport 1440×1100) |

Local Supabase runs with unused services disabled in `supabase/config.toml` (Realtime, Edge Runtime, Analytics, Vector, and the pooler). Public auth signup is disabled. The local seed is development-only.

## Summary of results

| Check | Command | Result |
|---|---|---|
| TypeScript project build | `npm run typecheck` | Pass |
| Unit tests | `npm test` | 49/49 pass (7 files) |
| Production build | `npm run build` | Pass; Vite reports a >500 kB chunk warning |
| Lint | `npm run lint` | 0 errors; React advisory warnings only |
| Database, RLS, and RPC smoke test | `npm run smoke` | 29/29 pass |
| Live Cloudflare Function smoke test | `$env:API_BASE_URL="http://127.0.0.1:8788"; npm run smoke` | 29/29 pass |
| HTTP, SPA routing, and security headers | Manual probes against Wrangler | Pass |
| Branding, logo, and palette | Headless Edge + source and asset checks | Pass |
| Browser storefront, checkout, and dashboard flow | Headless Edge via DevTools protocol | Pass |
| QR code rendering and PNG download | Headless Edge via DevTools protocol | Pass |
| Public payment page with enabled/disabled methods | Headless Edge via DevTools protocol | Pass |
| Light and dark themes (desktop, mobile, RTL) | Headless Edge via DevTools protocol | Pass |
| Hosted migration `0007_product_images.sql` | `npx supabase db push --remote --yes` | Pass; `image_urls` is `text[]`, `NOT NULL`, default `{}` |
| Live seller auth, storage limit, and gallery data | Supabase REST/Storage checks | Pass; 6 MB upload rejected, two-image product stored and removed |
| CSV shipping import and product gallery bundle | Live Cloudflare Pages asset check | Pass; both UIs present in the deployed JavaScript |
| Large originals compressed in the browser | Headless Edge + live Supabase | Pass; 17.17 MB → 1.80 MB WebP at 2000×1333, 21.72 MB rejected |
| Production cache and theme CSP headers | Live `curl`/HTTP probes | Pass; immutable assets and theme hash retained |
| Live seller order notification | Production order + Cloudflare Function tail | Pass; Resend accepted message `01a21815-5a8a-7e56-a5a7-95135ebb345b`, and the retried order logged `idempotent retry` without a second send |

## Unit tests

`npm test` runs Vitest:

```
Test Files  7 passed (7)
Tests       49 passed (49)
```

| File | Coverage |
|---|---|
| `src/lib/delivery.test.ts` | Delivery options require both a global switch and a fee; shipping fee selection; subtotal calculation and invalid line handling. |
| `tests/functions/order-validation.test.ts` | Pay-on-delivery orders pass server validation and `MANUAL` orders are rejected. |
| `src/lib/format.test.ts` | DZD grouping and fallback; initials; singular/plural helpers. |
| `src/lib/validation.test.ts` | Algerian phone normalization and validation; checkout form errors; optional email; non-negative integer parsing. |
| `src/lib/csv.test.ts` | BOM/CRLF/quoted fields, escaped quotes, embedded line breaks, UTF-16 Excel exports, shipped CSV template, comma/semicolon/tab delimiters, `sep=` lines, header suffixes, folded wilaya names, blank-fee clearing, invalid fees/codes, duplicates, and missing headers with detected-header messages. |
| `tests/email.test.ts` | Seller email configuration checks, Settings contact-email fallback, reply-to, idempotency key, totals and dashboard link in the body, opt-in customer confirmation, and Resend error propagation. |

## Type check, build, and lint

- `npm run typecheck` completes without errors.
- `npm run build` transforms 254 modules and writes the production bundle:
  - CSS: 59.59 kB (10.72 kB gzip)
  - JavaScript: 827.58 kB (231.00 kB gzip)
  - Vite warns that the main chunk is larger than 500 kB. This is a performance warning, not a build failure.
- `npm run lint` reports no errors. The remaining warnings are React advisory rules (`set-state-in-effect` and fast-refresh export warnings), not functional failures.

## Backend, RLS, and order-function smoke test

`scripts/smoke-test.mjs` creates temporary users, products, orders, and payment methods, then removes them. It is intended for a local database only.

Run without `API_BASE_URL`:

```powershell
npm run smoke
```

Result: **29/29 checks passed**. Coverage:

1. Public store settings are readable; 58 wilaya rows exist with no duplicate or missing codes.
2. Anonymous users cannot read orders or payment methods, cannot insert/update catalogue data, and cannot execute `create_order`.
3. Seller and buyer auth users can be created; the profile trigger creates profile rows; only the seller receives `is_seller`.
4. A non-seller cannot read orders or write products.
5. The seller can manage categories, products, shipping fees, payment methods, and store settings.
6. Checkout flags expose booleans only, not account data.
7. The public payment page hides disabled methods and returns nothing for unknown slugs.
8. COD orders recalculate prices and reserve stock; retrying the same idempotency key returns the same order.
9. Price mismatches and insufficient stock are rejected without side effects.
10. The smoke test still exercises the legacy `MANUAL` database path to confirm historical schema behavior; the active Cloudflare endpoint rejects `MANUAL` before calling the RPC.
11. Closing the store is enforced by the order function. Pay on delivery is always enabled in the MVP settings and default.
12. An unconfigured wilaya/delivery route is rejected.
13. Cancelling restores stock exactly once, and a cancelled order cannot be reopened.
14. Only the seller can regenerate the payment slug.
15. The eleventh order in 15 minutes from one IP hash is rate-limited.
16. The database is left open and usable for manual testing.

Run against the real Cloudflare Pages Function:

```powershell
npm run build
npm run dev:functions   # terminal 1
$env:API_BASE_URL="http://127.0.0.1:8788"
npm run smoke           # terminal 2
```

Result: **29/29 checks passed**, including the endpoint-specific checks:

- Honeypot submissions return `400 SPAM_REJECTED`.
- Invalid phone numbers return `400`.
- A valid order returns `201` with an order number.
- Replaying the same request returns the same order instead of creating a duplicate.
- The endpoint test data is cleaned up afterwards.

## Live seller notification

A real `POST /api/orders` was submitted against the production Cloudflare Function on deployment `9e769551-230e-4d96-9489-e5e026ada7fb`. The API returned `201`, and the Function tail showed:

```
[email] seller notification sent for ORD-2026-0004 (01a21815-5a8a-7e56-a5a7-95135ebb345b)
[email] skipped for ORD-2026-0004: idempotent retry.
```

Customer confirmations stayed disabled. The temporary orders were deleted and the test product stock was restored to 6; production was left with 0 orders.

## HTTP, SPA routing, and security headers

Probes against Wrangler (`http://127.0.0.1:8788`):

| Request | Result |
|---|---|
| `GET /` | `200`, HTML with Flex Store title |
| `GET /admin/login` | `200`, SPA root present |
| `GET /pay/test-slug` | `200`, SPA root present |
| Main JavaScript asset | `200`, 777,833 bytes |
| `Content-Security-Policy` header | Present |
| `X-Frame-Options` header | `DENY` |
| `Referrer-Policy` header | `strict-origin-when-cross-origin` |
| `GET /api/orders` | `405 METHOD_NOT_ALLOWED` |
| `POST` with `text/plain` | `415 INVALID_CONTENT_TYPE` |
| `POST` with malformed JSON | `400 INVALID_JSON` |
| `POST` with `{}` | `400 VALIDATION_ERROR` with per-field messages |

Vite's `/api` proxy was also verified against Wrangler, returning the same `405` for a `GET`.

## Branding, logo, and palette verification

The rebrand was checked against the supplied logo (`assets/images/flexLogo.png`) and seven-colour palette (`assets/images/color_pallete.jpg`).

- The source logo is a 1024×1024 transparent PNG. Its visible bounds were cropped with 24 px of padding and saved as `public/flexstore-logo.png` (509×679, about 217 kB).
- `public/favicon.png` and `public/apple-touch-icon.png` were generated from the cropped logo on a navy rounded tile. `index.html` links both, uses `#04202e` as the theme colour, and titles the document **Flex Store**.
- `StoreLogo` now renders the Flex Store asset by default with `object-contain` and a transparent background, while still preferring a custom `logo_url` uploaded in Settings. The logo was verified on the storefront header, product page, cart, checkout, order confirmation, footer, seller login, and dashboard.
- The palette is defined once in `src/index.css`: navy `#04202e`, brand `#0f5e83`, brand-dark `#0a3c55`, accent `#1786b4` (with an accessible `#0f6f96` text token in light mode), horizon `#4fb3da`, glacier `#98d5ee`, and ice `#e1f2fa`, with supporting frost, edge, steel, and paper tones. Old olive/cream/sand/clay/sage tokens and their hex values are gone.
- The browser confirmed the computed body background is `rgb(225, 242, 250)` (`#e1f2fa`), the primary buttons use `#0f5e83`, and all pages render the new logo and title. No visible **MiniStore** text remained.
- The package is renamed to `flexstore`, the local `store_settings.store_name` is **Flex Store**, and seller emails use the configured store name with the new palette.
- The local seller auth email was renamed from `seller@ministore.local` to `seller@flexstore.local`; the password was left unchanged. Sign-in with the new email succeeded and the old address was rejected.

## Browser storefront, checkout, and dashboard flow

A headless Edge session drove the rebranded UI against Vite and the local Supabase instance:

1. Loaded the storefront and confirmed the **Flex Store** title, header name, and `/flexstore-logo.png` image (509×679, loaded successfully).
2. Opened the seeded product and confirmed the title suffix, price, and Flex Store header logo.
3. Added the product to the cart and confirmed the 2 500 DZD line total and checkout link.
4. Opened checkout, selected Algiers (wilaya 16), and confirmed the total was **3 100 DZD** (2 500 product + 600 home delivery).
5. Filled a test customer, submitted the order, and reached the confirmation page with **ORD-2026-0018** and the 3 100 DZD total.
6. Verified through the REST API that the order persisted with `total_dzd = 3100`, `shipping_fee_dzd = 600`, and stock reduced from 50 to 49.
7. Cancelled the order; stock returned to **50**. Deleted the test order and confirmed no matching order remained.
8. Signed in as `seller@flexstore.local`, loaded the dashboard, Settings, and Payments pages, and confirmed the Flex Store name and logo appeared.
9. The Settings page showed **Flex Store** in the store-name field, and the QR code still downloaded successfully.

## QR code and payment page

- The dashboard Payments page rendered a QR code generated in the browser as a `data:image/png;base64` URL (about 21.5 kB).
- Clicking **Download PNG** produced a valid `payment-qr-<slug>.png` (21,543 bytes) through the browser download flow.
- The public payment page was tested with two methods: one enabled and one disabled. The enabled method's label, holder, bank, account number, and instructions were shown; the disabled method's details were absent.
- With the payment page switched off, the same slug showed **Payment page unavailable** and no account details.
- The test methods were deleted and the payment page was switched off afterwards.

## Light and dark theme

- The theme is controlled by `data-theme="light|dark"` on `<html>`. All palette tokens are declared once in `src/index.css` and exposed to Tailwind through `@theme inline`, so existing utilities such as `bg-ice`, `text-navy`, `border-edge`, and `text-steel` switch automatically.
- A small inline script in `index.html` applies the stored or system theme before React mounts, avoiding a flash of the wrong theme. `ThemeProvider` (`src/context/ThemeContext.tsx`) persists the choice in `localStorage` under `flexstore_theme`, follows `prefers-color-scheme` until the user chooses explicitly, and syncs the choice across tabs.
- `ThemeToggle` is available in the storefront header, the seller login page, the setup page, and the dashboard (desktop sidebar, mobile header, and mobile drawer). It exposes an accessible label such as **Switch to dark mode**; on the multilingual storefront that label is translated with the rest of the UI.
- Token roles were made explicit for both themes: page background, surface, raised surface, soft fill, text, muted text, subtle text, border, border-strong, brand text, brand surface, brand contrast, accent, danger, info, success, and warning. Solid brand surfaces stay dark enough for white text in both themes, while dark mode uses a lighter brand colour for links and icons.
- The invalid earlier `steel` value (near-white) and the dark-on-dark `.admin-field` value were replaced. Fields now share one light/dark-aware style, including placeholders, focus rings, disabled states, and browser autofill colours. Disabled buttons use muted frost/steel colours instead of translucent white text.
- Fixed previously low-contrast combinations: accent eyebrows on ice, the login panel's `glacier` label, semi-transparent white text on brand panels, the low-stock badge, and the disabled **Place order** button. The `danger-soft` token used by error alerts and field errors was also missing from the theme map; it is now defined for both themes and verified on the sign-in error alert.
- Browser verification covered home, product, cart, checkout, seller login, dashboard overview, products, categories (including the add-category modal), shipping, payments, settings, product editor, and order detail in both themes. A script computed WCAG contrast for every visible text node; the final pass reported **0 issues** in both themes on the tested pages.
- A **390×844** mobile viewport was checked for the storefront and dashboard, and the Arabic RTL storefront was checked in dark mode. The theme toggle and mixed LTR/RTL layout rendered correctly.
- The system-preference path was tested by clearing `localStorage` and emulating `prefers-color-scheme: dark`: the page loaded in dark mode with no stored value. Clicking the toggle stored `light` and switched the page.
- Re-verified after the theme work: `npm run typecheck`, `npm test` (24/24), `npm run lint` (0 errors), and `npm run build` all pass. The production build writes `dist/assets/index-Db3PgSFh.css` (57.91 kB) and `dist/assets/index-O-hngy8A.js` (810.65 kB); Vite still reports the >500 kB chunk warning.

## Production deployment (23 November 2026)

- Deployed to **https://flexstore-ivn.pages.dev** on Cloudflare Pages (free) with a hosted Supabase project in `eu-west-1` (free).
- All six migrations are applied. `0006_table_grants.sql` was added because the new hosted project had no default table `GRANT`s: `anon` and `service_role` both received `permission denied` until the explicit grants were pushed.
- Verified database state: 58 shipping rates, one store settings row, `store-assets` storage bucket, and the seller profile (`lexflex.store@gmail.com`) with `is_seller = true`.
- Configured operational defaults for launch: home/pickup/cash-on-delivery enabled, Algiers home 600 DZD and pickup 400 DZD. No demo products were added; the seller adds real inventory from the dashboard.
- Cloudflare runtime secrets and build-time `VITE_` variables are stored in gitignored `.dev.vars.production` and `.env.production`; five runtime secrets uploaded successfully.
- Live probes passed: `/`, `/admin/login`, and a deep link `/admin/orders/abc` all return 200 via SPA fallback; security headers are present; `/assets/*` is served with `max-age=31536000, immutable`; `POST /api/orders` returns structured validation errors and `GET` returns 405.
- A headless browser loaded the live storefront and seller login with no application errors. It did reveal that the CSP blocked the inline no-flash theme script; the script's SHA-256 hash was added to `script-src` in `public/_headers`. Regenerate that hash whenever the inline script changes.
- A full production order test used a temporary product and was cleaned up afterwards: `POST /api/orders` returned **201** with `ORD-2026-0001`, an identical retry returned the **same order** (idempotency), stock fell from 10 to 9, and all test rows were removed. The order-number sequence was reset afterwards so the first real order is again `ORD-2026-0001`.

## CSV shipping prices and product galleries (26 November 2026)

- Migration `0007_product_images.sql` was pushed with `npx supabase db push --remote --yes`. A read-only schema query confirmed `products.image_urls` is a `text[]`, `NOT NULL`, with default `'{}'`, and a check constraint limiting it to six non-null entries.
- `npm run typecheck`, `npm test` (**32/32** in 4 files), `npm run lint` (0 errors), and `npm run build` all pass. The new build writes `dist/assets/index-Dq90qnIi.css` (59.47 kB) and `dist/assets/index-DIubSc0z.js` (822.32 kB); the >500 kB chunk warning remains.
- Unit tests cover the BOM/CRLF/quoted-field CSV parser, semicolon files, folded wilaya names (`Béjaïa` → `Bejaia`), blank-fee clearing, invalid fees/codes, duplicates, and missing headers. Import is merge-only: unlisted wilayas keep their current fees, and nothing is written until the seller clicks **Save changes**.
- Deployed with `npm run deploy` to **https://flexstore-ivn.pages.dev** (deployment `6090d187`). Five runtime secrets were uploaded, and the live asset hash matches the local build.
- Live REST/Storage checks passed: seller login returned a token, 58 shipping rates remain readable with Algiers at **600/400**, two valid PNG uploads succeeded, a 6 MB upload was rejected, and a temporary product with two image URLs was created and read back through the anon API. `image_url` matched the first gallery entry. The temporary product and images were deleted.
- Live HTTP checks confirmed the deployed JavaScript contains the **CSV shipping prices** and **Product images** UI, the no-flash theme CSP hash is still present, and hashed assets are served with `max-age=31536000, immutable`.
- The existing production product was left untouched: **Laptop Stand Metal**, active, with its original image.

## Upload and CSV import fixes (26 November 2026)

- **Image upload fix.** The file input cleared `event.target.value` before the selected `FileList` was consumed, which could empty the selection and leave the editor with nothing to upload. The selection is now copied to an array first, and `handleFiles` takes `File[]`.
- **CSV compatibility.** Import now accepts comma, semicolon, and tab delimiters, Excel `sep=` preamble lines, UTF-16LE/BE exports, header suffixes such as `home_fee_dzd (DZD)`, and extra aliases (`homeprice`, `home delivery fee`, `frais domicile`, `point retrait`, and Arabic headers). Error messages echo the detected header so a wrong file is easy to diagnose.
- **On-page guidance.** The Shipping page now shows the exact required header `wilaya_code,wilaya_name,home_fee_dzd,pickup_fee_dzd` with a note that code or name plus one fee column is enough and that the template is the easiest start.
- `npm run typecheck`, `npm test` (**34/34** in 4 files), `npm run lint` (0 errors), and `npm run build` all pass.
- Deployed with `npm run deploy` to **https://flexstore-ivn.pages.dev** (deployment `2ad9e79a`); five runtime secrets were uploaded.
- **Live browser upload check passed** in headless Edge: seller signed in, a real PNG was set on the file input, the thumbnail appeared, the product saved, and the stored row had one `image_urls` entry with `image_url` mirroring it. Temporary product and uploaded file were deleted afterwards.
- **Live browser CSV check passed** in headless Edge: the required-column guide was visible, a UTF-16LE Excel CSV imported, `777/555` were staged for Algiers in the form, no missing-column error appeared, and nothing was saved — Algiers remains **600/400**.
- Verification confirmed 0 leftover `__ui_upload_check__` products in the production database.
- **Observation after verification (12:41 UTC):** a read-only query found the `products` table empty, so the **Laptop Stand Metal** row is no longer present. Its image file `products/0447e099-…jpg` still exists in the `store-assets` bucket, all 58 shipping rates are unchanged, and there are no orders. The automated browser checks only deleted rows whose name was exactly `__ui_upload_check__`. Supabase physical backups and PITR are unavailable on this project (`walg_enabled` true, `pitr_enabled` false, backup list empty), so the row cannot be restored from the host. Re-add the product from the dashboard once its price and stock are known.

## Large image originals and in-browser compression (26 November 2026)

- The dashboard now accepts JPEG/PNG/WebP originals up to **20 MB**. Each file is decoded locally with `createImageBitmap` (falling back to an `<img>` element), scaled so its longest side is at most **2000 px**, and re-encoded in the browser. The first attempt uses WebP quality **0.90**; if the result is over **2 MB** it tries 0.82 and 0.75 at full size, then 1600/1400/1200 px only if necessary. The highest-quality copy at or below the **5 MB** cap is kept. The original bytes are never uploaded.
- The Supabase bucket remains at its 5 MB limit as a safety net, so no migration was needed for this change.
- `npm run typecheck`, `npm test` (**45/45** in 6 files), `npm run lint` (0 errors), and `npm run build` pass. The build writes `dist/assets/index-BEeizlR6.js` (827.58 kB) with the usual >500 kB chunk warning.
- Deployed with `npm run deploy` to **https://flexstore-ivn.pages.dev** (deployment `4575e07d`).
- **Live headless-Edge verification:** a generated **17.17 MB, 3000×2000** PNG was selected through the real file input, compressed to **1.80 MB WebP at 2000×1333**, uploaded, and saved on a temporary product; `image_url` mirrored `image_urls[0]`. A **21.72 MB** PNG was rejected with **Images must be 20 MB or smaller.** and never entered the gallery. The temporary product and its object were deleted.
- The seller re-created **Laptop Stand Metal** (1200 DZD, stock 6, active, no images) at 13:13 UTC. Its earlier image file `products/0447e099-…jpg` still exists in the bucket and can be reattached by re-uploading it.
- Stored objects stayed at 1 (the surviving Laptop Stand image) and all 58 shipping rates remain intact after the live check.

## Final local state after testing

- Store name: **Flex Store**; store **open**; cash on delivery, home delivery, and pickup **enabled**.
- Local seller: `seller@flexstore.local` (password unchanged from the local setup).
- Seeded product: `Handwoven cotton scarf`, price 2 500 DZD, stock **50**, active.
- Orders: **none** (all test orders removed).
- Payment methods: **none**; public payment page **disabled**.
- Algiers (wilaya 16): home **600 DZD**, pickup **400 DZD**. All other wilayas remain unset.

## How to repeat the checks

```powershell
# 1. Start the local stack and reapply migrations + seed
npm run db:start
npm run db:reset

# 2. Create .env.local and .dev.vars (see README), then create the seller user.
# 3. Run the automated checks
npm run typecheck
npm test
npm run build
npm run lint
npm run smoke

# 4. Exercise the real Cloudflare Function
npm run dev:functions
# In a second terminal:
$env:API_BASE_URL="http://127.0.0.1:8788"
npm run smoke

# 5. Run the app for a manual pass
npm run dev
```

The seller account is not created by migrations. After `db:reset`, recreate it using the steps in the README, then sign in at `http://localhost:5173/admin/login`.

`npm run smoke` modifies and then restores local settings. It should not be pointed at a production database.

## Known gaps

The following were not automated or not exercised during this verification:

- **Mobile and responsive layouts.** The full checkout flow was exercised at a desktop viewport (1440×1100). The theme pass also checked the storefront and dashboard at 390×844, but the complete purchase flow and tablet widths were not re-run at mobile sizes.
- **Cross-browser behavior.** Only Microsoft Edge 158 was tested. Chrome, Firefox, and Safari were not.
- **Multi-file selection through the browser UI.** A single real image was uploaded through the live browser file input after the fix. Selecting or dropping several files at once, and drag/drop, were not automated; multi-image storage itself was verified earlier through the API.
- **Image compression edge cases.** Compression was verified with a synthetic 20 MP PNG. Real camera JPEGs, HEIC/HEIF input, animated WebP, transparent PNGs, and low-memory mobile devices were not exercised. EXIF metadata is stripped as a side effect of canvas re-encoding.
- **Email delivery.** Resend is not configured locally (`RESEND_API_KEY` is empty), so seller notifications and customer confirmations were skipped. Orders were verified to succeed without email. Resend delivery, bounce handling, and email failure logging were not exercised.
- **Hosted order flow after 26 November.** The original production order test covered `POST /api/orders`, idempotency, stock, and cleanup. It was not repeated after the CSV/gallery release because those changes do not touch the order endpoint.
- **Load and performance.** No load, stress, or Lighthouse testing was done. The main JavaScript bundle also triggers Vite's 500 kB chunk warning.
- **Backup and restore.** Supabase free-plan backup behavior was not tested.
- **Accessibility tooling.** Controls are keyboard-friendly and labelled, but no automated accessibility audit was run.
