# Email setup (Resend)

Order emails are optional. The order is saved and the customer sees the confirmation page even if Resend is missing, misconfigured, or down. Email sending runs after the response with Cloudflare's `waitUntil`, and failures are logged only.

## 1. Create a Resend account

1. Sign up at <https://resend.com>.
2. Stay on the free plan: about 3,000 emails per month and 100 per day.
3. Create an API key under **API Keys**. Sending permission is enough.
4. Keep the key out of the repository. It belongs only in `.dev.vars` locally and in encrypted Cloudflare variables in production.

## 2. Verify a sending domain

Resend requires a verified domain for reliable delivery, especially to arbitrary customer addresses.

1. In Resend, open **Domains → Add domain**.
2. Enter a domain you control, for example `mail.example.com`.
3. Add the DNS records Resend shows (SPF, DKIM, and usually DMARC guidance).
4. Wait for verification. DNS can take a few minutes to a few hours.
5. Use a sender on that domain:

```
EMAIL_FROM=Flex Store <orders@mail.example.com>
```

The display name can be anything; the address must be on the verified domain.

### Testing without a domain

Resend's `onboarding@resend.dev` sender can only send to the email address that owns the Resend account. That is enough to test seller notifications, but not customer confirmations. Do not use it for a live store.

## 3. Configure Cloudflare variables

Add these as encrypted runtime variables in the Pages project:

| Name | Example |
|---|---|
| `RESEND_API_KEY` | `re_...` |
| `SELLER_EMAIL` | `owner@example.com` |
| `EMAIL_FROM` | `Flex Store <orders@mail.example.com>` |
| `CUSTOMER_EMAILS_ENABLED` | `false` initially |

`RESEND_API_KEY` and `EMAIL_FROM` are required. The seller recipient comes from `SELLER_EMAIL`, falling back to **Settings → Contact email** when the secret is empty. If neither is set, emails are skipped with a log line naming the missing values.

Set `CUSTOMER_EMAILS_ENABLED=true` only after:

- The sending domain is verified.
- You are comfortable sending customer confirmations.
- You have checked the customer email field is optional and validated.

## 4. What is sent

### Seller notification

- Subject: `New Flex Store order ORD-YYYY-NNNN`
- Customer name, phone, delivery method, wilaya, commune, address, payment method.
- Item table and totals.
- Customer notes and pickup instructions when present.
- A button linking to `/admin/orders/<order-id>` on `SITE_URL`.

### Customer confirmation (optional)

- Subject: `Order ORD-YYYY-NNNN received`
- Store name, order number, item table, totals, delivery and payment summary.
- Sent only when the customer supplied an email address and `CUSTOMER_EMAILS_ENABLED=true`.

No passwords, tokens, or service keys are included in emails.

## 5. Best-effort behavior

- The Function saves the order first, then schedules emails.
- A failed seller email is caught and logged; the API still returns the order.
- A failed customer email is caught separately and never affects the seller email or the order.
- The Function checks whether the idempotency key already produced an order. A retry returns the original order and skips the notification entirely.
- Resend calls also use idempotency keys based on the order id and audience as a second layer against duplicate sends.

Cloudflare may terminate a `waitUntil` task if the worker is evicted, but the order remains valid. Treat email as a convenience, not a guarantee.

### Local development

- Order emails are skipped unless `RESEND_API_KEY` and `EMAIL_FROM` are set in `.dev.vars`, plus a seller recipient (`SELLER_EMAIL` or the dashboard contact email).
- To test without sending real mail, leave Resend empty and watch the Function log for `[email] skipped`.
- Supabase Auth emails (password recovery, invitations) are separate. Locally they appear in Mailpit at <http://127.0.0.1:54324>, not in Resend.

## 6. Deliverability checklist

- Send from a verified domain, not a free mailbox.
- Keep SPF and DKIM records intact.
- Publish a DMARC record. Start with `p=none` while monitoring.
- Use a real reply-to or monitored sender address.
- Avoid spammy subject lines and excessive links.
- Do not send customer emails until the domain is fully verified.
- Check the Resend dashboard for bounces and complaints.
- Keep volumes under the free-tier daily limit; a busy day can exhaust 100 emails quickly.

## 7. Troubleshooting

| Symptom | Check |
|---|---|
| `[email] skipped ... missing ...` | The log names each missing value: `RESEND_API_KEY`, `EMAIL_FROM`, or a seller recipient (`SELLER_EMAIL` / Settings contact email). |
| `Resend responded with 403` | The API key is invalid, restricted, or the sender domain is not verified. |
| `Resend responded with 422` | The from address or recipient is invalid, or the domain does not allow that sender. |
| Seller email arrives, customer email does not | `CUSTOMER_EMAILS_ENABLED` is not `true`, or the customer left email empty. |
| Customer email goes to spam | Verify SPF/DKIM/DMARC, warm the domain, and avoid URL shorteners. |
| Duplicate emails | Confirm the idempotent-retry guard and the Resend idempotency key are present; do not remove either. |
| `401 restricted_api_key` from a management endpoint | The key has sending-only permission. That is fine for order emails; use a full-access key only for dashboard/API management tasks. |
| Emails stopped after a plan limit | Check the Resend dashboard for the daily/monthly quota. Orders are unaffected. |
