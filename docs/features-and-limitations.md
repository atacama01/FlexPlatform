# Features and limitations

## Storefront

- Home page with store branding, description, search, category filters, and a responsive product grid.
- Product pages with an image gallery (up to six photos, keyboard-accessible thumbnails), description, price, stock state, quantity selection, and add-to-cart.
- Cart persists in `localStorage`; quantities can be changed or removed.
- Checkout collects full name, phone, email (optional), wilaya, commune, address, delivery method, payment method, and notes.
- 58 wilayas, each with independently optional home and pickup fees.
- Delivery options are shown only when the method is globally enabled and a fee exists for the selected wilaya.
- Cash on delivery and manual bank/CCP transfer, each shown only when the seller has enabled it.
- Order confirmation with order number, totals, delivery details, and a payment link for manual orders.
- Public payment page with enabled account details, copy buttons, contact links, and a QR code.
- Store-closed state: browsing stays available, checkout is blocked with the configured message.
- Mobile-first layout, keyboard-friendly controls, empty states, loading skeletons, and error recovery.
- Light and dark themes with a persistent toggle in the header; the first visit follows the system preference, and every surface, field, badge, and status uses accessible contrast in both themes.
- DZD formatting with grouped thousands and whole dinars only.

## Seller dashboard

- Password sign-in through Supabase Auth; no public registration.
- Route guard plus database-enforced seller checks. A non-seller account cannot read or change store data.
- Overview: new orders, total orders, active products, low stock, delivered sales, shipping coverage, and a readiness checklist.
- Orders: status filters, search by order number/name/phone/wilaya, totals, and creation dates.
- Order detail: items, customer contact, delivery address, pickup instructions, customer notes, payment method, timestamps, stock-restoration state.
- Order workflow: `NEW → CONFIRMED → PROCESSING → SHIPPED → DELIVERED`, or cancel. Cancellation is final and restores stock exactly once.
- Seller email notification through Resend on Starter and Pro orders only, sent to the store's configured notification address (or its owner), with customer contact, delivery details, items, totals, notes, and a dashboard link. Emails are best-effort and never block or fail the order.
- Private internal notes, never shown to customers.
- Products: create, edit, hide/show, delete, stock control, category assignment, up to six image uploads (originals up to 20 MB, compressed in the browser to at most 2000 px, usually under 2 MB) or external URLs, reorder to choose the main photo. Uploads also store a ~500 px thumbnail used by cards, carts and gallery strips, and identical compressed images are deduplicated by content hash.
- Categories: create, edit, delete. Deleting a category leaves its products uncategorised.
- Shipping: all 58 wilayas in one table, editable home and pickup fees, validation, bulk save, search, reset, CSV download of current fees, and CSV import that merges listed rows into the form for review before saving. CSV import accepts comma, semicolon, or tab files, UTF-8/UTF-16 Excel exports, common header variants, and shows the required column names on the page.
- Payments: enable/disable the public page, manage multiple methods, choose enabled methods, copy the public link, regenerate the slug, generate and download a PNG QR code.
- Settings: store name, description, logo, contact phone/email, open/closed state, closed message, delivery methods, pickup instructions, cash on delivery.
- Toasts, confirmations for destructive actions, loading states, and per-field validation.
- Light and dark themes, with a toggle in the desktop sidebar and the mobile dashboard header.

## Backend and data

- PostgreSQL schema with enums, check constraints, foreign keys, and indexes.
- RLS on every table.
- `is_seller()` security-definer helper used by policies and seller-only RPCs.
- Public reads limited to active products, categories, shipping rates, and public store settings.
- `create_order(jsonb)` security-definer RPC, executable only by `service_role`.
- Server-side validation of:
  - Store open state and configuration.
  - Product existence and active state.
  - Stock availability.
  - Quantities after merging duplicate cart lines.
  - Wilaya, delivery method, and fee availability.
  - Payment method availability.
  - Customer name, Algerian phone, commune, address, notes, and email length.
  - Expected subtotal and shipping fee (price-change detection).
- Deterministic product locking (`order by id for update`) to reduce deadlock risk.
- Stock reserved inside the order transaction and restored once on cancellation.
- Cancelled orders cannot be reopened.
- Idempotency through a unique key and advisory transaction lock; retries return the original order.
- Order numbers in the form `ORD-YYYY-NNNN`, using Africa/Algiers time.
- IP hashes for rate limiting; raw IPs are not stored by the application.
- Rate limit: 10 orders per 15 minutes per IP hash.
- Sanitized payment page RPC and seller-only slug regeneration.
- Profile auto-creation trigger for Supabase Auth users.
- Storage bucket with a 5 MB per-file limit and JPEG/PNG/WebP restrictions. Larger originals are resized and re-encoded in the browser before upload, so the original file never leaves the seller's device and the bucket limit remains a safety net.
- `products.image_urls text[]` holds up to six photos in display order; `image_url` mirrors the first for backward compatibility.

## Server endpoint

- Single `POST /api/orders` Cloudflare Pages Function.
- JSON content-type check, 64 KB body limit, and Zod validation.
- Hidden `website` honeypot field.
- Service-role key used only server-side.
- Database error codes mapped to 400/409/422/429/503 responses.
- Emails scheduled with `waitUntil`; failures never change the order result.
- Security headers and CSP configured for Cloudflare Pages.
- SPA redirects for direct dashboard links.

## Testing and quality

- Unit tests for currency formatting, phone normalization/validation, checkout validation, integer parsing, delivery option selection, payment option selection, subtotal calculation, RFC-style CSV parsing, shipping CSV validation, and wilaya code/name matching.
- TypeScript strict mode across the app, Vite config, and Cloudflare Functions.
- Production build verified locally.
- No test-only code paths in production; the database smoke test uses the real RPCs and RLS.

## Intentional limitations

### Commerce

- **No online payment gateway.** Payment is cash on delivery or manual transfer. The seller confirms transfers outside the app.
- **One seller only.** There is no multi-vendor support, commissions, or seller onboarding.
- **One currency.** All prices are whole Algerian dinars. There is no multi-currency or decimal support.
- **No tax, discounts, coupons, or gift cards.**
- **No variants.** A product has one price and one stock count; size/colour options would need separate products.
- **Shipping is per wilaya, not per commune or weight.** Home and pickup fees are flat per wilaya.
- **No delivery-carrier integration or tracking numbers.** Status changes are manual.
- **No automatic order confirmation calls or SMS.**

### Customer experience

- **No customer accounts.** Customers check out as guests. Order history is not available to them.
- **No public order tracking.** The confirmation is stored only in the browser session. Customers must keep their order number or email.
- **English and Arabic only.** The storefront supports both with RTL layout; the seller dashboard remains English-only. French is not implemented.
- **No product reviews, wishlists, or recommendations.**
- **No real-time dashboard.** Refreshing or reopening a page fetches current data; there are no live subscriptions or charts.

### Operations

- **No automatic backups on the Supabase free plan.** Export before risky changes.
- **Supabase free projects pause after seven days of inactivity.** The first request after a pause may be slow.
- **No background job queue.** Email is scheduled per request with `waitUntil`; a lost worker can lose a notification, though the order remains.
- **No audit log.** Internal notes and status history are not versioned.
- **IP rate limiting is best-effort.** It depends on Cloudflare forwarding a client IP and uses a hash, so shared networks can hit the limit together. The honeypot and validation are additional layers, not absolute protection.
- **No CAPTCHA.**
- **Public payment slug is readable from public settings.** This is required to build the link; secrecy relies on its 128-bit randomness. Regenerate it if it leaks.
- **Deleting a product does not change past orders.** Order items keep the name and price, but stock restoration skips deleted products.
- **Image optimisation is browser-side.** Full images remain up to 2000 px; listing thumbnails are ~500 px. Very large or external images still increase page weight.
- **Storage cleanup is best-effort.** Removed product images and replaced logos are deleted after the database change succeeds, but a failed cleanup can leave an orphan until the next manual run of `scripts/cleanup-orphan-images.mjs`.
- **External image URLs are trusted input.** Only `http(s)` is enforced. The store owner is responsible for the content.
- **One Cloudflare Pages deployment.** The live site is on the free `*.pages.dev` domain; custom domains are not configured.
- **Free-tier limits apply.** See the Cloudflare, Supabase, and Resend docs for current quotas.

## Out of scope by design

- Customer accounts and login
- Online card/Edahabia/CIB payment
- Multi-seller marketplace
- Native mobile apps
- French translations and a translated seller dashboard
- Automated delivery integration
- Analytics dashboards and charts
- Automated backups
