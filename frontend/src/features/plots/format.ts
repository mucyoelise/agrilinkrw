import type { TFunction } from 'i18next'

import { intlLocale } from '@/lib/format'

import type { AreaUnit } from './api'

/** "1.5 ha", "50 ares", "2,500 m²". Display only; the API converts units exactly. */
export function formatArea(value: string, unit: AreaUnit, t: TFunction, language = 'en'): string {
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  const formatted = new Intl.NumberFormat(intlLocale(language), {
    maximumFractionDigits: 4,
  }).format(number)
  return t(`areaUnits.${unit}.value`, { value: formatted, count: number })
}
