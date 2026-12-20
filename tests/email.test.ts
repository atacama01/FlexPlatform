import { afterEach, describe, expect, it, vi } from 'vitest'
import { sendOrderEmails } from '../functions/_lib/email'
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
    SELLER_EMAIL: 'seller@example.com',
    CUSTOMER_EMAILS_ENABLED: 'false',
    SITE_URL: 'https://store.example.com',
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

describe('sendOrderEmails', () => {
  it('skips a seller notification when email is not configured', async () => {
    const fetchMock = mockResend()
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})

    await sendOrderEmails(validEnv({ RESEND_API_KEY: '' }), order, 'Flex Store', 'https://store.example.com')

    expect(fetchMock).not.toHaveBeenCalled()
    expect(info).toHaveBeenCalledWith(expect.stringContaining('missing RESEND_API_KEY'))
  })

  it('sends the seller notification and uses the Settings contact email as fallback', async () => {
    const fetchMock = mockResend()
    vi.spyOn(console, 'info').mockImplementation(() => {})

    await sendOrderEmails(
      validEnv({ SELLER_EMAIL: '' }),
      order,
      'Flex Store',
      'https://store.example.com/',
      'owner@example.com',
    )

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.resend.com/emails')
    const email = sentEmail(fetchMock, 0)
    expect(email.to).toEqual(['owner@example.com'])
    expect(email.reply_to).toEqual(['customer@example.com'])
    expect(email.subject).toBe('New Flex Store order ORD-2026-0001')
    expect(email.html).toContain('Laptop Stand Metal')
    expect(email.html).toMatch(/1[\s\u00a0\u202f]800 DZD/)
    expect(email.text).toContain('https://store.example.com/admin/orders/' + order.id)
  })

  it('sends a customer confirmation only when it is enabled', async () => {
    const fetchMock = mockResend()
    vi.spyOn(console, 'info').mockImplementation(() => {})

    await sendOrderEmails(
      validEnv(),
      order,
      'Flex Store',
      'https://store.example.com',
      undefined,
      true,
    )

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(sentEmail(fetchMock, 0).to).toEqual(['seller@example.com'])
    expect(sentEmail(fetchMock, 1).to).toEqual(['customer@example.com'])
    expect(sentEmail(fetchMock, 1).subject).toBe('Order ORD-2026-0001 received')
  })

  it('rejects when Resend declines the seller notification', async () => {
    mockResend(false)
    vi.spyOn(console, 'info').mockImplementation(() => {})

    await expect(
      sendOrderEmails(validEnv(), order, 'Flex Store', 'https://store.example.com'),
    ).rejects.toThrow('Resend responded with 400')
  })
})
