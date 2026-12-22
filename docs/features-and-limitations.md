# Features and limitations

## Storefront

- Home page with store branding, description, search, category filters, and a responsive product grid.
- Product pages with an image gallery (up to six photos, keyboard-accessible thumbnails), description, price, stock state, quantity selection, and add-to-cart.
- Cart persists in `localStorage`; quantities can be changed or removed.
- Checkout collects full name, phone, email (optional), wilaya, commune, address, delivery method, and notes.
- 58 wilayas, each with independently optional home and pickup fees.
- Delivery options are shown only when the method is globally enabled and a fee exists for the selected wilaya.
- Pay on delivery only: the customer places the order online and pays the delivery agency when the order arrives or is collected. It is always enabled and is the only checkout option in the MVP.
- Order confirmation with order number, totals, delivery details, and pay-on-delivery instructions.
- Store-closed state: browsing stays available, checkout is blocked with the configured message.
- Mobile-first layout, keyboard-friendly controls, empty states, loading skeletons, and error recovery.
- Light and dark themes with a persistent toggle in the header; the first visit follows the system preference, and every surface, field, badge, and status uses accessible contrast in both themes.
- DZD formatting with grouped thousands and whole dinars only.

## Seller dashboard

- Password sign-in through Supabase Auth; no public registration.
- Route guard plus database-enforced seller checks. A non-seller account cannot read or change store data.
- Overview: new orders, total orders, active products, low stock, delivered sales, shipping coverage, and a readiness checklist.
- Orders: status filters, search by order number/name/phone/wilaya, totals, and creation dates.
- Order detail: items, customer contact, delivery address, pickup instructions, customer notes, pay-on-delivery summary, timestamps, stock-restoration state. Historical manual orders remain readable.
- Order workflow: `NEW → CONFIRMED → PROCESSING → SHIPPED → DELIVERED`, or cancel. Cancellation is final and restores stock exactly once.
- Seller email notification through Resend on Starter and Pro orders only, sent to the store's configured notification address (or its owner), with customer contact, delivery details, items, totals, notes, and a dashboard link. Emails are best-effort and never block or fail the order.
- Private internal notes, never shown to customers.
- Products: create, edit, hide/show, delete, stock control, category assignment, up to six image uploads (originals up to 20 MB, compressed in the browser to at most 2000 px, usually under 2 MB) or external URLs, reorder to choose the main photo. Uploads also store a ~500 px thumbnail used by cards, carts and gallery strips, and identical compressed images are deduplicated by content hash.
- Categories: create, edit, delete. Deleting a category leaves its products uncategorised.
- Shipping: all 58 wilayas in one table, editable home and pickup fees, validation, bulk save, search, reset, CSV download of current fees, and CSV import that merges listed rows into the form for review before saving. CSV import accepts comma, semicolon, or tab files, UTF-8/UTF-16 Excel exports, common header variants, and shows the required column names on the page.
- Payments: pay on delivery is fixed on as the only MVP option; no seller payment-method or QR-code screen.
- Settings: store name, description, logo, contact phone/email, open/closed state, closed message, delivery methods, and pickup instructions.
- Settings → Domain: on Starter/Pro, add one custom subdomain and remove it before choosing another. Cloudflare credentials stay server-side; DNS uses one CNAME record. Pending, failed, inactive and detached domains never resolve to a storefront.
- Arabic and English in the seller dashboard, with a toggle beside the theme control and a mirrored RTL layout in Arabic.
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
  - Pay-on-delivery is enforced server-side; manual payment requests are rejected.
  - Customer name, Algerian phone, commune, address, notes, and email length.
  - Expected subtotal and shipping fee (price-change detection).
- Deterministic product locking (`order by id for update`) to reduce deadlock risk.
- Stock reserved inside the order transaction and restored once on cancellation.
- Cancelled orders cannot be reopened.
- Idempotency through a unique key and advisory transaction lock; retries return the original order.
- Order numbers in the form `ORD-YYYY-NNNN`, using Africa/Algiers time.
- IP hashes for rate limiting; raw IPs are not stored by the application.
- Rate limit: 10 orders per 15 minutes per IP hash.
- Profile auto-creation trigger for Supabase Auth users.
- Storage bucket with a 5 MB per-file limit and JPEG/PNG/WebP restrictions. Larger originals are resized and re-encoded in the browser before upload, so the original file never leaves the seller's device and the bucket limit remains a safety net.
- `products.image_urls text[]` holds up to six photos in display order; `image_url` mirrors the first for backward compatibility.

## Server endpoint

- `POST /api/orders` and `GET/POST/DELETE /api/domains` Cloudflare Pages Functions.
- JSON content-type check, 64 KB body limit, and Zod validation.
- Hidden `website` honeypot field.
- Service-role key used only server-side.
- Database error codes mapped to 400/409/422/429/503 responses.
- Emails scheduled with `waitUntil`; failures never change the order result.
- Security headers and CSP configured for Cloudflare Pages.
- SPA redirects for direct dashboard links.

## Testing and quality

- Unit tests for currency formatting, phone normalization/validation, checkout validation, integer parsing, delivery option selection, pay-on-delivery enforcement, subtotal calculation, RFC-style CSV parsing, shipping CSV validation, and wilaya code/name matching.
- TypeScript strict mode across the app, Vite config, and Cloudflare Functions.
- Production build verified locally.
- No test-only code paths in production; the database smoke test uses the real RPCs and RLS.

## Intentional limitations

### Commerce

- **No online payment gateway.** Payment is pay on delivery only. The seller hands the order to the delivery agency and the customer pays when it arrives or is collected.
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
- **English and Arabic only.** Both the storefront and seller dashboard support EN/AR with RTL layout in Arabic. French is not implemented.
- **No product reviews, wishlists, or recommendations.**
- **No real-time dashboard.** Refreshing or reopening a page fetches current data; there are no live subscriptions or charts.

### Operations

- **No automatic backups on the Supabase free plan.** Export before risky changes.
- **Supabase free projects pause after seven days of inactivity.** The first request after a pause may be slow.
- **No background job queue.** Email is scheduled per request with `waitUntil`; a lost worker can lose a notification, though the order remains.
- **No audit log.** Internal notes and status history are not versioned.
- **IP rate limiting is best-effort.** It depends on Cloudflare forwarding a client IP and uses a hash, so shared networks can hit the limit together. The honeypot and validation are additional layers, not absolute protection.
- **No CAPTCHA.**
- **Legacy payment rows remain in the database.** They are not exposed in the MVP UI and no new manual payment orders are accepted; they are kept only for historical record and rollback.
- **Deleting a product does not change past orders.** Order items keep the name and price, but stock restoration skips deleted products.
- **Image optimisation is browser-side.** Full images remain up to 2000 px; listing thumbnails are ~500 px. Very large or external images still increase page weight.
- **Storage cleanup is best-effort.** Removed product images and replaced logos are deleted after the database change succeeds, but a failed cleanup can leave an orphan until the next manual run of `scripts/cleanup-orphan-images.mjs`.
- **External image URLs are trusted input.** Only `http(s)` is enforced. The store owner is responsible for the content.
- Custom domains support one CNAME subdomain per store (for example `shop.example.com`). Bare apex domains, nameserver changes, wildcard domains, and Cloudflare-for-SaaS are not supported.
- DNS changes can take up to 24 hours; Cloudflare status is checked when the Domain tab is opened or refreshed.
- Cloudflare custom-domain deletion can fail. In that case the mapping becomes `cleanup_failed`, no success is reported, and cleanup must be retried before a different domain can be added or the store downgraded.
- **Free-tier limits apply.** See the Cloudflare, Supabase, and Resend docs for current quotas.

## Out of scope by design

- Customer accounts and login
- Online card/Edahabia/CIB payment
- Multi-seller marketplace
- Native mobile apps
- Manual bank-transfer/CCP payment, public payment pages, and QR codes in the active MVP UI
- Automated delivery integration
- Analytics dashboards and charts
- Automated backups
