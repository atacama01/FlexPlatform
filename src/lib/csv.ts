import type { ShippingRate } from '../types/domain'
import { foldText } from './utils'

const MAX_FEE = 1000000

export type CsvDelimiter = ',' | ';' | '\t'

export interface ShippingFeeCells {
  home: string
  pickup: string
}

export interface ShippingCsvUpdate {
  code: number
  home: number | null
  pickup: number | null
}

export interface ShippingCsvResult {
  updates: ShippingCsvUpdate[]
  errors: string[]
  warnings: string[]
  rowCount: number
}

function normalizeHeader(value: string): string {
  return foldText(value).replace(/[^\p{L}\p{N}]/gu, '')
}

function normalizeWilayaName(value: string): string {
  return foldText(value).replace(/\s+/g, ' ').trim()
}

function csvCell(value: string): string {
  return /[",;\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

function detectDelimiter(input: string): CsvDelimiter {
  const firstLine = input.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] || ''
  const counts: Array<[CsvDelimiter, number]> = [
    [',', (firstLine.match(/,/g) || []).length],
    [';', (firstLine.match(/;/g) || []).length],
    ['\t', (firstLine.match(/\t/g) || []).length],
  ]
  counts.sort((left, right) => right[1] - left[1])
  return counts[0][1] > 0 ? counts[0][0] : ','
}

/** Decodes CSV bytes, including UTF-16 files exported by some Excel versions. */
export function decodeCsvBytes(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2))
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2))
  }

  const sample = bytes.subarray(0, Math.min(120, bytes.length))
  let evenNulls = 0
  let oddNulls = 0
  for (let index = 0; index < sample.length; index += 1) {
    if (sample[index] === 0) {
      if (index % 2 === 0) evenNulls += 1
      else oddNulls += 1
    }
  }
  if (oddNulls > sample.length / 4 && evenNulls < sample.length / 10) {
    return new TextDecoder('utf-16le').decode(bytes)
  }
  if (evenNulls > sample.length / 4 && oddNulls < sample.length / 10) {
    return new TextDecoder('utf-16be').decode(bytes)
  }

  return new TextDecoder('utf-8').decode(bytes)
}

/** Small RFC-4180-style parser: quoted fields, escaped quotes, CRLF, and BOM. */
export function parseCsv(input: string, delimiter: CsvDelimiter = ','): string[][] {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]

    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"'
          index += 1
        } else {
          quoted = false
        }
      } else {
        field += char
      }
      continue
    }

    if (char === '"' && field.trim() === '') {
      quoted = true
      field = ''
    } else if (char === delimiter) {
      row.push(field)
      field = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index += 1
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += char
    }
  }

  row.push(field)
  rows.push(row)
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ''))
}

export function feeCellsFromRates(rates: ShippingRate[]): Record<number, ShippingFeeCells> {
  const cells: Record<number, ShippingFeeCells> = {}
  for (const rate of rates) {
    cells[rate.wilaya_code] = {
      home: rate.home_fee_dzd === null ? '' : String(rate.home_fee_dzd),
      pickup: rate.pickup_fee_dzd === null ? '' : String(rate.pickup_fee_dzd),
    }
  }
  return cells
}

export function buildShippingCsv(
  rates: ShippingRate[],
  values: Record<number, ShippingFeeCells> = feeCellsFromRates(rates),
): string {
  const lines = ['wilaya_code,wilaya_name,home_fee_dzd,pickup_fee_dzd']
  for (const rate of rates) {
    const current = values[rate.wilaya_code] || { home: '', pickup: '' }
    lines.push(
      [
        String(rate.wilaya_code),
        rate.wilaya_name,
        current.home,
        current.pickup,
      ]
        .map(csvCell)
        .join(','),
    )
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`
}

function parseCode(raw: string): number | null | undefined {
  const value = raw.trim()
  if (!value) return null
  if (!/^\d+(?:\.0+)?$/.test(value)) return undefined
  const code = Number.parseInt(value, 10)
  return code >= 1 && code <= 58 ? code : undefined
}

function parseFee(raw: string, label: string, rowNumber: number): number | null | string {
  const value = raw.trim().replace(/\u00a0/g, '')
  if (!value || value === '-' || value.toLowerCase() === 'null') return null
  if (!/^\d+$/.test(value)) {
    return `Row ${rowNumber}: ${label} must be a whole dinar amount or blank.`
  }
  const fee = Number(value)
  if (!Number.isSafeInteger(fee) || fee > MAX_FEE) {
    return `Row ${rowNumber}: ${label} cannot exceed ${MAX_FEE.toLocaleString('en-US')} DZD.`
  }
  return fee
}

export function parseShippingCsv(input: string, rates: ShippingRate[]): ShippingCsvResult {
  const delimiter = detectDelimiter(input)
  const rows = parseCsv(input, delimiter)
  if ((rows[0]?.[0] || '').trim().toLowerCase().startsWith('sep=')) {
    rows.shift()
  }
  const result: ShippingCsvResult = {
    updates: [],
    errors: [],
    warnings: [],
    rowCount: Math.max(0, rows.length - 1),
  }

  const header = (rows[0] || []).map(normalizeHeader)
  const indexOf = (names: string[]): number | undefined => {
    const index = header.findIndex((value) => names.includes(value))
    return index === -1 ? undefined : index
  }
  const indexContaining = (fragments: string[]): number | undefined => {
    const index = header.findIndex((value) =>
      fragments.some((fragment) => value.includes(fragment)),
    )
    return index === -1 ? undefined : index
  }

  const codeIndex =
    indexOf(['wilayacode', 'code', 'wilayanumber', 'numero', 'رمزالولاية', 'الرمز']) ??
    indexContaining(['wilayacode', 'رمزالولاية'])
  const nameIndex =
    indexOf(['wilayaname', 'wilaya', 'nomwilaya', 'اسمالولاية']) ??
    indexContaining(['wilayaname', 'اسمالولاية'])
  const homeIndex =
    indexOf([
      'homefeedzd',
      'homedeliveryfee',
      'homefee',
      'homeprice',
      'home',
      'maison',
      'domicile',
      'fraisdomicile',
      'fraislivraison',
      'prixdomicile',
      'توصيلالمنزل',
      'سعرالتوصيل',
      'التوصيلللمنزل',
    ]) ?? indexContaining(['home', 'domicile', 'livraison', 'توصيل'])
  const pickupIndex =
    indexOf([
      'pickupfeedzd',
      'pickuppointfee',
      'pickupfee',
      'pickupprice',
      'pickup',
      'retrait',
      'pointretrait',
      'fraisenlevement',
      'سعرالاستلام',
      'نقطةالاستلام',
      'الاستلام',
    ]) ?? indexContaining(['pickup', 'retrait', 'استلام'])

  const foundHeader = (rows[0] || [])
    .map((cell) => cell.trim())
    .filter(Boolean)
    .join(', ')

  if (codeIndex === undefined && nameIndex === undefined) {
    result.errors.push(
      `Add a wilaya_code or wilaya_name column to the CSV.${foundHeader ? ` Found header: ${foundHeader}.` : ''}`,
    )
  }
  if (homeIndex === undefined && pickupIndex === undefined) {
    result.errors.push(
      `Add a home_fee_dzd and/or pickup_fee_dzd column to the CSV.${foundHeader ? ` Found header: ${foundHeader}.` : ''} Use exactly: wilaya_code,wilaya_name,home_fee_dzd,pickup_fee_dzd.`,
    )
  }
  if (result.errors.length > 0) return result

  const byCode = new Map(rates.map((rate) => [rate.wilaya_code, rate]))
  const byName = new Map(
    rates.map((rate) => [normalizeWilayaName(rate.wilaya_name), rate]),
  )
  const seen = new Set<number>()

  for (let rowIndex = 1; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex]
    const rowNumber = rowIndex + 1
    const codeRaw = codeIndex === undefined ? '' : row[codeIndex]?.trim() || ''
    const nameRaw = nameIndex === undefined ? '' : row[nameIndex]?.trim() || ''
    if (!codeRaw && !nameRaw) continue

    let rate: ShippingRate | undefined
    if (codeRaw) {
      const code = parseCode(codeRaw)
      if (code === undefined || code === null) {
        result.errors.push(
          `Row ${rowNumber}: "${codeRaw}" is not a wilaya code from 1 to 58.`,
        )
        continue
      }
      rate = byCode.get(code)
      if (!rate) {
        result.errors.push(`Row ${rowNumber}: wilaya code ${code} was not found.`)
        continue
      }
      if (nameRaw && normalizeWilayaName(nameRaw) !== normalizeWilayaName(rate.wilaya_name)) {
        result.warnings.push(
          `Row ${rowNumber}: code ${code} was used; the name "${nameRaw}" was ignored.`,
        )
      }
    } else {
      rate = byName.get(normalizeWilayaName(nameRaw))
      if (!rate) {
        result.errors.push(`Row ${rowNumber}: wilaya "${nameRaw}" was not found.`)
        continue
      }
    }

    if (seen.has(rate.wilaya_code)) {
      result.warnings.push(
        `Row ${rowNumber}: ${rate.wilaya_name} appeared more than once; the first value was kept.`,
      )
      continue
    }

    const homeRaw = homeIndex === undefined ? '' : row[homeIndex] || ''
    const pickupRaw = pickupIndex === undefined ? '' : row[pickupIndex] || ''
    const home = parseFee(homeRaw, 'Home fee', rowNumber)
    const pickup = parseFee(pickupRaw, 'Pickup fee', rowNumber)
    const rowErrors = [home, pickup].filter(
      (value): value is string => typeof value === 'string',
    )

    if (rowErrors.length > 0) {
      result.errors.push(...rowErrors)
      continue
    }

    result.updates.push({
      code: rate.wilaya_code,
      home: home as number | null,
      pickup: pickup as number | null,
    })
    seen.add(rate.wilaya_code)
  }

  if (result.updates.length === 0 && result.errors.length === 0) {
    result.errors.push('The CSV contains no wilaya rows to import.')
  }

  return result
}
