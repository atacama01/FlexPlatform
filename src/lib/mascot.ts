import { brandName, isFyndoraBrand } from '../config/brand'

export const MASCOT_PACKS = [
  { id: 'flexy', label: isFyndoraBrand() ? brandName : 'Flexy' },
  { id: 'wassel', label: 'Wassel' },
  { id: 'sneaker', label: 'Sneaker' },
  { id: 'robodrop', label: 'Robo Drop' },
  { id: 'chick', label: 'Chick' },
  { id: 'berrad', label: 'Berrad' },
  { id: 'cat', label: 'Cat' },
  { id: 'hanger', label: 'Hanger' },
  { id: 'phone', label: 'Phone' },
  { id: 'perfume', label: 'Perfume' },
  { id: 'camel', label: 'Camel' },
  { id: 'fennec', label: 'Fennec' },
  { id: 'date', label: 'Dates' },
] as const

export type MascotPack = (typeof MASCOT_PACKS)[number]['id']

export const DEFAULT_MASCOT_PACK: MascotPack = 'flexy'

export function isMascotPack(value: string): value is MascotPack {
  return MASCOT_PACKS.some((pack) => pack.id === value)
}

export function normalizeMascotPack(value: string | null | undefined): MascotPack {
  const trimmed = (value || '').trim()
  return isMascotPack(trimmed) ? trimmed : DEFAULT_MASCOT_PACK
}

export function mascotPackLabel(value: string | null | undefined): string {
  const pack = normalizeMascotPack(value)
  return MASCOT_PACKS.find((item) => item.id === pack)?.label ?? (isFyndoraBrand() ? brandName : 'Flexy')
}
