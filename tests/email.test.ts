import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  resolveSellerRecipient,
  sellerEmailsAllowed,
  sendOrderEmails,
} from '../functions/_lib/email'
import type { Env, RpcOrder } from '../functions/_lib/types'

const order: RpcOrder = {
  id: '11111111-1111-4111-8111-111111111111',
  store_id: '22222222-2222-4222-8222-222222222222',
  order_number: 'ORD-2026-0001',
  customer_name: 'Test Customer',
  customer_phone: '0555123456',
  customer_email: 'customer@example.com',
  wilaya_code: 16,
  wilaya_name: 'Alger',
  commune: 'Bab Ezzouar',
  delivery_address: '12 Rue des Oliviers',
  delivery_method: 'HOME',
  pickup_point_info: null,
  notes: 'Leave at the door',
  payment_method: 'COD',
  subtotal_dzd: 1200,
  shipping_fee_dzd: 600,
  total_dzd: 1800,
  status: 'NEW',
  created_at: '2026-11-26T12:00:00.000Z',
  items: [
    {
      product_name: 'Laptop Stand Metal',
      unit_price_dzd: 1200,
      quantity: 1,
      line_total_dzd: 1200,
    },
  ],
}

function validEnv(overrides: Partial<Env> = {}): Env {
  return {
    RESEND_API_KEY: 're_test_key',
    EMAIL_FROM: 'Flex Store <orders@example.com>',
    SITE_URL: 'https://store.example.com',
    ...overrides,
  }
}

function options(overrides: Partial<Parameters<typeof sendOrderEmails>[4]> = {}) {
  return {
    plan: 'starter',
    sellerRecipient: 'owner@example.com',
    customerEmailsEnabled: false,
    ...overrides,
  }
}

function mockResend(ok = true) {
  const fetchMock = vi.fn(
    async (_input: unknown, _init?: { body?: string }) =>
      new Response(JSON.stringify(ok ? { id: 'msg_test' } : { message: 'failed' }), {
        status: ok ? 200 : 400,
        headers: { 'Content-Type': 'application/json' },
      }),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function sentEmail(fetchMock: ReturnType<typeof mockResend>, index: number) {
  const init = fetchMock.mock.calls[index]?.[1]
  return JSON.parse(String(init?.body ?? '{}')) as {
    from: string
    to: string[]
    reply_to?: string[]
    subject: string
    html: string
    text: string
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('sellerEmailsAllowed', () => {
  it('only allows Starter and Pro plans', () => {
    expect(sellerEmailsAllowed('free')).toBe(false)
    expect(sellerEmailsAllowed('starter')).toBe(true)
    expect(sellerEmailsAllowed('pro')).toBe(true)
    expect(sellerEmailsAllowed(undefined)).toBe(false)
  })
})

describe('resolveSellerRecipient', () => {
  it('uses the first valid address and ignores blank or malformed values', () => {
    expect(
      resolveSellerRecipient([
        '  ',
        'not-an-email',
        ' orders@example.com ',
        'owner@example.com',
      ]),
    ).toBe('orders@example.com')
    expect(resolveSellerRecipient([null, undefined, ''])).toBeNull()
  })
})

describe('sendOrderEmails', () => {
  it('skips seller emails on the Free plan without contacting Resend', async () => {
    const fetchMock = mockResend()
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})

    await sendOrderEmails(
      validEnv(),
      order,
      'Flex Store',
      'https://store.example.com',
      options({ plan: 'free' }),
    )

    expect(fetchMock).not.toHaveBeenCalled()
    expect(info).toHaveBeenCalledWith(expect.stringContaining('not included in this plan'))
  })

  it('skips a seller notification when email is not configured', async () => {
    const fetchMock = mockResend()
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})

    await sendOrderEmails(
      validEnv({ RESEND_API_KEY: '' }),
      order,
      'Flex Store',
      'https://store.example.com',
      options(),
    )

    expect(fetchMock).not.toHaveBeenCalled()
    expect(info).toHaveBeenCalledWith(expect.stringContaining('missing RESEND_API_KEY'))
  })

  it('skips when there is no seller recipient', async () => {
    const fetchMock = mockResend()
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})

    await sendOrderEmails(
      validEnv(),
      order,
      'Flex Store',
      'https://store.example.com',
      options({ sellerRecipient: null }),
    )

    expect(fetchMock).not.toHaveBeenCalled()
    expect(info).toHaveBeenCalledWith(expect.stringContaining('missing notification email'))
  })

  it('sends the seller notification to the resolved recipient', async () => {
    const fetchMock = mockResend()
    vi.spyOn(console, 'info').mockImplementation(() => {})

    await sendOrderEmails(
      validEnv(),
      order,
      'Flex Store',
      'https://store.example.com/',
      options({ sellerRecipient: 'seller@example.com' }),
    )

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.resend.com/emails')
    const email = sentEmail(fetchMock, 0)
    expect(email.to).toEqual(['seller@example.com'])
    expect(email.reply_to).toEqual(['customer@example.com'])
    expect(email.subject).toBe('New Flex Store order ORD-2026-0001')
    expect(email.html).toContain('Laptop Stand Metal')
    expect(email.html).toMatch(/1[\s\u00a0\u202f]800 DZD/)
    expect(email.text).toContain('https://store.example.com/admin/orders/' + order.id)
  })

  it('sends a customer confirmation only when it is enabled and distinct', async () => {
    const fetchMock = mockResend()
    vi.spyOn(console, 'info').mockImplementation(() => {})

    await sendOrderEmails(
      validEnv(),
      order,
      'Flex Store',
      'https://store.example.com',
      options({ plan: 'pro', customerEmailsEnabled: true }),
    )

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(sentEmail(fetchMock, 0).to).toEqual(['owner@example.com'])
    expect(sentEmail(fetchMock, 1).to).toEqual(['customer@example.com'])
    expect(sentEmail(fetchMock, 1).subject).toBe('Order ORD-2026-0001 received')
  })

  it('does not email the same address twice when the customer is the seller', async () => {
    const fetchMock = mockResend()
    vi.spyOn(console, 'info').mockImplementation(() => {})

    await sendOrderEmails(
      validEnv(),
      order,
      'Flex Store',
      'https://store.example.com',
      options({ customerEmailsEnabled: true, sellerRecipient: 'CUSTOMER@example.com' }),
    )

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('rejects when Resend declines the seller notification', async () => {
    mockResend(false)
    vi.spyOn(console, 'info').mockImplementation(() => {})

    await expect(
      sendOrderEmails(validEnv(), order, 'Flex Store', 'https://store.example.com', options()),
    ).rejects.toThrow('Resend responded with 400')
  })
})
