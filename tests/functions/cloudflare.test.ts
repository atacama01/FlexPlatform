import { describe, expect, it, vi } from 'vitest'
import { addPagesDomain, deletePagesDomain, verifyPagesDomainDetached } from '../../functions/_lib/cloudflare'
import type { Env } from '../../functions/_lib/types'

const env: Env = {
  CLOUDFLARE_API_TOKEN: 'token',
  CLOUDFLARE_ACCOUNT_ID: 'acct',
  CLOUDFLARE_PAGES_PROJECT: 'flexstore-ivn',
}

describe('Cloudflare Pages domain helper', () => {
  it('adds a domain and parses validation fields', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          result: {
            name: 'shop.example.com',
            status: 'pending',
            validation_data: { txt_name: '_cf-custom-hostname.shop', txt_value: 'abc' },
          },
        }),
        { status: 200 },
      ),
    )

    const result = await addPagesDomain(env, 'shop.example.com')

    expect(fetchMock).toHaveBeenCalledOnce()
    expect(result).toMatchObject({
      name: 'shop.example.com',
      status: 'pending',
      txtName: '_cf-custom-hostname.shop',
      txtValue: 'abc',
    })
  })

  it('treats 404 delete as already detached', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, errors: [{ message: 'not found' }] }), { status: 404 }),
    )
    await expect(deletePagesDomain(env, 'shop.example.com')).resolves.toBeUndefined()
  })

  it('fails verification when Cloudflare still has the domain', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, result: { name: 'shop.example.com', status: 'active' } }), {
        status: 200,
      }),
    )
    await expect(verifyPagesDomainDetached(env, 'shop.example.com')).rejects.toThrow(/still has this domain/)
  })
})
