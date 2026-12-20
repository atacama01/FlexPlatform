import { describe, expect, it } from 'vitest'
import {
  buildShippingCsv,
  decodeCsvBytes,
  parseCsv,
  parseShippingCsv,
} from './csv'
import type { ShippingRate } from '../types/domain'

const rates = [
  makeRate(6, 'Béjaïa'),
  makeRate(16, 'Alger'),
  makeRate(36, 'Tizi Ouzou'),
  makeRate(69, 'El Abiodh Sidi Cheikh'),
]

function makeRate(code: number, name: string): ShippingRate {
  return {
    store_id: '00000000-0000-0000-0000-000000000001',
    wilaya_code: code,
    wilaya_name: name,
    home_fee_dzd: code === 16 ? 600 : null,
    pickup_fee_dzd: code === 16 ? 400 : null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }
}

describe('parseCsv', () => {
  it('handles a BOM, CRLF, quoted commas, and escaped quotes', () => {
    const rows = parseCsv('\uFEFFname,note\r\n"Alger, centre","He said ""hello"""\r\n')
    expect(rows).toEqual([
      ['name', 'note'],
      ['Alger, centre', 'He said "hello"'],
    ])
  })

  it('keeps line breaks inside quoted fields', () => {
    expect(parseCsv('a,b\n"one\ntwo",3')).toEqual([
      ['a', 'b'],
      ['one\ntwo', '3'],
    ])
  })

  it('ignores blank rows', () => {
    expect(parseCsv('a,b\n\n1,2\n\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ])
  })
})

describe('decodeCsvBytes', () => {
  it('decodes UTF-16LE files exported by Excel', () => {
    const buffer = Buffer.from(
      '\uFEFFwilaya_code,wilaya_name,home_fee_dzd,pickup_fee_dzd\r\n16,Alger,600,400\r\n',
      'utf16le',
    )
    const decoded = decodeCsvBytes(
      buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
    )
    expect(decoded).toContain('wilaya_code,wilaya_name')
    expect(decoded).toContain('16,Alger,600,400')
  })
})

describe('buildShippingCsv', () => {
  it('includes all wilayas, the current fees, and an Excel-friendly BOM', () => {
    const csv = buildShippingCsv(rates)
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain('wilaya_code,wilaya_name,home_fee_dzd,pickup_fee_dzd')
    expect(csv).toContain('16,Alger,600,400')
    expect(csv).toContain('6,Béjaïa,,')
    expect(csv.endsWith('\r\n')).toBe(true)
  })
})

describe('parseShippingCsv', () => {
  it('merges listed rows and matches folded wilaya names', () => {
    const csv = 'wilaya_code,wilaya_name,home_fee_dzd,pickup_fee_dzd\n,Bejaia,450,\n36,Tizi Ouzou,500,300\n'
    const result = parseShippingCsv(csv, rates)

    expect(result.errors).toEqual([])
    expect(result.updates).toEqual([
      { code: 6, home: 450, pickup: null },
      { code: 36, home: 500, pickup: 300 },
    ])
    expect(result.updates).toHaveLength(2)
  })

  it('clears fees for blank cells and accepts semicolon-delimited files', () => {
    const csv = 'wilaya_code;wilaya_name;home_fee_dzd;pickup_fee_dzd\n16;Alger;;\n'
    const result = parseShippingCsv(csv, rates)

    expect(result.errors).toEqual([])
    expect(result.updates).toEqual([{ code: 16, home: null, pickup: null }])
  })

  it('accepts the newly added wilaya code 69', () => {
    const csv =
      'wilaya_code,wilaya_name,home_fee_dzd,pickup_fee_dzd\n69,El Abiodh Sidi Cheikh,700,500\n'
    const result = parseShippingCsv(csv, rates)

    expect(result.errors).toEqual([])
    expect(result.updates).toEqual([{ code: 69, home: 700, pickup: 500 }])
  })

  it('accepts tab-delimited files, sep= lines, and extra header suffixes', () => {
    const csv =
      'sep=\t\nwilaya_code\twilaya_name\thome_fee_dzd (DZD)\tpickup_fee_dzd (DZD)\n16\tAlger\t650\t450\n'
    const result = parseShippingCsv(csv, rates)

    expect(result.errors).toEqual([])
    expect(result.updates).toEqual([{ code: 16, home: 650, pickup: 450 }])
  })

  it('reports invalid codes, fees, and duplicates while keeping valid rows', () => {
    const csv = [
      'wilaya_code,wilaya_name,home_fee_dzd,pickup_fee_dzd',
      '99,Nowhere,100,100',
      '16,Alger,-5,300',
      '16,Alger,700,350',
      '16,Alger,800,400',
      '6,Bejaia,250,150',
    ].join('\n')
    const result = parseShippingCsv(csv, rates)

    expect(result.updates).toEqual([
      { code: 16, home: 700, pickup: 350 },
      { code: 6, home: 250, pickup: 150 },
    ])
    expect(result.errors.some((error) => error.includes('not a wilaya code'))).toBe(true)
    expect(result.errors.some((error) => error.includes('Home fee'))).toBe(true)
    expect(result.warnings.some((warning) => warning.includes('more than once'))).toBe(true)
  })

  it('rejects files without the expected columns and shows the detected header', () => {
    const result = parseShippingCsv('name,price\nAlger,600\n', rates)
    expect(
      result.errors.some((error) =>
        error.startsWith('Add a wilaya_code or wilaya_name column to the CSV.'),
      ),
    ).toBe(true)
    expect(
      result.errors.some((error) =>
        error.startsWith('Add a home_fee_dzd and/or pickup_fee_dzd column to the CSV.'),
      ),
    ).toBe(true)
    expect(result.errors.some((error) => error.includes('Found header: name, price'))).toBe(
      true,
    )
  })
})
