import { getBrandName } from './brand'
import type { Env, RpcOrder } from './types'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Free stores see new orders in the dashboard but never send seller emails. */
export function sellerEmailsAllowed(plan: string | null | undefined): boolean {
  return plan === 'starter' || plan === 'pro'
}

/**
 * Pick the first usable seller address. Candidates are ordered by priority by
 * the caller: notification email, owner account email, public contact email.
 */
export function resolveSellerRecipient(
  candidates: Array<string | null | undefined>,
): string | null {
  for (const candidate of candidates) {
    const value = candidate?.trim()
    if (value && EMAIL_PATTERN.test(value)) return value
  }
  return null
}

function escapeHtml(value: string | null | undefined): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

function formatDzd(value: number): string {
  return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(value)} DZD`
}

function deliveryLabel(order: RpcOrder): string {
  return order.delivery_method === 'HOME' ? 'Home delivery' : 'Pickup point'
}

function paymentLabel(order: RpcOrder): string {
  return order.payment_method === 'COD' ? 'Cash on delivery' : 'Bank transfer / CCP'
}

function orderRows(order: RpcOrder): string {
  return order.items
    .map((item) => {
      const offer =
        item.offer_quantity && item.offer_total_dzd
          ? `<br /><span style=\"color:#0f5e83;font-size:12px;\">Offer: ${item.offer_quantity} for ${formatDzd(item.offer_total_dzd)}</span>`
          : ''
      return `
        <tr>
          <td style=\"padding:10px 0;border-bottom:1px solid #d7eaf5;\">
            ${escapeHtml(item.product_name)}<br />
            <span style=\"color:#4a6678;font-size:12px;\">Qty ${item.quantity} x ${formatDzd(item.unit_price_dzd)}</span>${offer}
          </td>
          <td style=\"padding:10px 0;border-bottom:1px solid #d7eaf5;text-align:right;white-space:nowrap;\">
            ${formatDzd(item.line_total_dzd)}
          </td>
        </tr>`
    })
    .join('')
}

function emailShell(
  storeName: string,
  title: string,
  content: string,
): string {
  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#e1f2fa;color:#04202e;font-family:Arial,Helvetica,sans-serif;">
    <div style="max-width:600px;margin:0 auto;padding:32px 16px;">
      <div style="background:#0f5e83;color:#e1f2fa;padding:24px 28px;border-radius:16px 16px 0 0;">
        <div style="font-size:12px;letter-spacing:0.14em;text-transform:uppercase;opacity:0.7;">${escapeHtml(storeName)}</div>
        <h1 style="margin:8px 0 0;font-size:24px;line-height:1.3;">${escapeHtml(title)}</h1>
      </div>
      <div style="background:#f8fcfe;padding:28px;border:1px solid #bfddec;border-top:0;border-radius:0 0 16px 16px;">
        ${content}
      </div>
      <p style="text-align:center;color:#6b8798;font-size:12px;margin-top:18px;">
        This email was sent automatically by ${escapeHtml(storeName)}.
      </p>
    </div>
  </body>
</html>`
}

function sellerEmailHtml(
  order: RpcOrder,
  dashboardUrl: string,
  storeName: string,
): string {
  const pickup = order.pickup_point_info
    ? `<p style="margin:8px 0 0;color:#4a6678;">Pickup instructions: ${escapeHtml(order.pickup_point_info)}</p>`
    : ''
  const notes = order.notes
    ? `<div style="margin-top:18px;padding:14px;background:#e1f2fa;border-radius:10px;">
         <strong>Customer notes</strong><p style="margin:6px 0 0;">${escapeHtml(order.notes)}</p>
       </div>`
    : ''

  return emailShell(
    storeName,
    `New order ${order.order_number}`,
    `<p style="margin:0 0 18px;font-size:16px;">
      A new order has been submitted by <strong>${escapeHtml(order.customer_name)}</strong>.
    </p>
    <table style="width:100%;border-collapse:collapse;font-size:14px;">
      <tbody>
        <tr><td style="padding:6px 0;color:#4a6678;">Order</td><td style="text-align:right;font-weight:bold;">${escapeHtml(order.order_number)}</td></tr>
        <tr><td style="padding:6px 0;color:#4a6678;">Phone</td><td style="text-align:right;">${escapeHtml(order.customer_phone)}</td></tr>
        <tr><td style="padding:6px 0;color:#4a6678;">Delivery</td><td style="text-align:right;">${escapeHtml(deliveryLabel(order))} — ${escapeHtml(order.wilaya_name)}, ${escapeHtml(order.commune)}</td></tr>
        <tr><td style="padding:6px 0;color:#4a6678;">Address</td><td style="text-align:right;">${escapeHtml(order.delivery_address)}</td></tr>
        <tr><td style="padding:6px 0;color:#4a6678;">Payment</td><td style="text-align:right;">${escapeHtml(paymentLabel(order))}</td></tr>
      </tbody>
    </table>
    ${pickup}
    <h2 style="font-size:16px;margin:24px 0 4px;">Items</h2>
    <table style="width:100%;border-collapse:collapse;font-size:14px;">
      <tbody>${orderRows(order)}</tbody>
    </table>
    <table style="width:100%;border-collapse:collapse;font-size:14px;margin-top:10px;">
      <tr><td style="padding:5px 0;color:#4a6678;">Subtotal</td><td style="text-align:right;">${formatDzd(order.subtotal_dzd)}</td></tr>
      <tr><td style="padding:5px 0;color:#4a6678;">Shipping</td><td style="text-align:right;">${formatDzd(order.shipping_fee_dzd)}</td></tr>
      <tr><td style="padding:10px 0 0;font-weight:bold;">Total</td><td style="padding:10px 0 0;text-align:right;font-weight:bold;font-size:17px;">${formatDzd(order.total_dzd)}</td></tr>
    </table>
    ${notes}
    <div style="margin-top:24px;">
      <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#0f5e83;color:#e1f2fa;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:bold;font-size:14px;">
        Open order in dashboard
      </a>
    </div>`,
  )
}

function customerEmailHtml(order: RpcOrder, storeName: string): string {
  return emailShell(
    storeName,
    `Thank you for your order`,
    `<p style="margin:0 0 18px;font-size:16px;">
      Hello ${escapeHtml(order.customer_name)},<br />
      Your order from <strong>${escapeHtml(storeName)}</strong> has been received.
    </p>
    <p style="margin:0 0 18px;font-size:14px;">
      <strong>Order number:</strong> ${escapeHtml(order.order_number)}
    </p>
    <table style="width:100%;border-collapse:collapse;font-size:14px;">
      <tbody>${orderRows(order)}</tbody>
    </table>
    <table style="width:100%;border-collapse:collapse;font-size:14px;margin-top:10px;">
      <tr><td style="padding:5px 0;color:#4a6678;">Subtotal</td><td style="text-align:right;">${formatDzd(order.subtotal_dzd)}</td></tr>
      <tr><td style="padding:5px 0;color:#4a6678;">Shipping</td><td style="text-align:right;">${formatDzd(order.shipping_fee_dzd)}</td></tr>
      <tr><td style="padding:10px 0 0;font-weight:bold;">Total</td><td style="padding:10px 0 0;text-align:right;font-weight:bold;">${formatDzd(order.total_dzd)}</td></tr>
    </table>
    <p style="margin:20px 0 0;color:#4a6678;font-size:13px;line-height:1.6;">
      Delivery: ${escapeHtml(deliveryLabel(order))} to ${escapeHtml(order.wilaya_name)}, ${escapeHtml(order.commune)}.<br />
      Payment: ${escapeHtml(paymentLabel(order))}.
    </p>`,
  )
}

interface ResendEmail {
  from: string
  to: string[]
  reply_to?: string[]
  subject: string
  html: string
  text: string
}

async function sendWithResend(
  apiKey: string,
  email: ResendEmail,
  idempotencyKey: string,
): Promise<string | null> {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify(email),
  })

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(
      `Resend responded with ${response.status}${detail ? `: ${detail.slice(0, 300)}` : ''}`,
    )
  }

  const body = (await response.json().catch(() => null)) as { id?: string } | null
  return body?.id ?? null
}

export interface OrderEmailOptions {
  plan: string | null | undefined
  sellerRecipient: string | null | undefined
  customerEmailsEnabled: boolean
}

export async function sendOrderEmails(
  env: Env,
  order: RpcOrder,
  storeName: string,
  siteUrl: string,
  options: OrderEmailOptions,
): Promise<void> {
  if (!sellerEmailsAllowed(options.plan)) {
    console.info(
      `[email] skipped for ${order.order_number}: seller emails are not included in this plan.`,
    )
    return
  }

  const apiKey = env.RESEND_API_KEY?.trim()
  const from = env.EMAIL_FROM?.trim()
  const recipient = options.sellerRecipient?.trim()

  if (!apiKey || !from || !recipient) {
    const missing = [
      !apiKey && 'RESEND_API_KEY',
      !from && 'EMAIL_FROM',
      !recipient && 'notification email (or owner / contact email)',
    ].filter(Boolean)
    console.info(
      `[email] skipped for ${order.order_number}: missing ${missing.join(', ')}.`,
    )
    return
  }

  const dashboardUrl = `${siteUrl.replace(/\/$/, '')}/admin/orders/${order.id}`
  const emailStoreName = storeName.replace(/\s+/g, ' ').trim() || getBrandName(env)
  const html = sellerEmailHtml(order, dashboardUrl, emailStoreName)
  const sellerText = [
    `New order ${order.order_number}`,
    `Customer: ${order.customer_name} (${order.customer_phone})`,
    `Delivery: ${deliveryLabel(order)} to ${order.wilaya_name}, ${order.commune}`,
    `Address: ${order.delivery_address}`,
    `Total: ${formatDzd(order.total_dzd)}`,
    `Open in dashboard: ${dashboardUrl}`,
  ].join('\n')

  const sellerMessageId = await sendWithResend(
    apiKey,
    {
      from,
      to: [recipient],
      reply_to: order.customer_email ? [order.customer_email] : undefined,
      subject: `New ${emailStoreName} order ${order.order_number}`,
      html,
      text: sellerText,
    },
    `order-${order.id}-seller`,
  )

  console.info(
    `[email] seller notification sent for ${order.order_number}${sellerMessageId ? ` (${sellerMessageId})` : ''}`,
  )

  if (
    options.customerEmailsEnabled &&
    order.customer_email &&
    order.customer_email.trim() !== '' &&
    order.customer_email.trim().toLowerCase() !== recipient.toLowerCase()
  ) {
    try {
      const customerMessageId = await sendWithResend(
        apiKey,
        {
          from,
          to: [order.customer_email],
          subject: `Order ${order.order_number} received`,
          html: customerEmailHtml(order, storeName),
          text: `Thank you for your order ${order.order_number}. Total: ${formatDzd(order.total_dzd)}.`,
        },
        `order-${order.id}-customer`,
      )

      console.info(
        `[email] customer confirmation sent for ${order.order_number}${customerMessageId ? ` (${customerMessageId})` : ''}`,
      )
    } catch (error) {
      // A customer confirmation failure must never look like an order failure.
      console.error(
        `[email] customer confirmation failed for ${order.order_number}`,
        error instanceof Error ? error.message : error,
      )
    }
  }
}
