import { addDays } from '@/lib/format'

import type { DateRange } from './api'

export const PERIODS = ['last30', 'thisMonth', 'lastMonth', 'thisYear'] as const
export type Period = (typeof PERIODS)[number]

/** Inclusive calendar ranges in Kigali dates. `today` is `YYYY-MM-DD`. */
export function periodRange(period: Period, today: string): Required<DateRange> {
  const monthStart = `${today.slice(0, 8)}01`
  switch (period) {
    case 'thisMonth':
      return { date_from: monthStart, date_to: today }
    case 'lastMonth': {
      const lastDay = addDays(monthStart, -1)
      return { date_from: `${lastDay.slice(0, 8)}01`, date_to: lastDay }
    }
    case 'thisYear':
      return { date_from: `${today.slice(0, 4)}-01-01`, date_to: today }
    case 'last30':
    default:
      return { date_from: addDays(today, -29), date_to: today }
  }
}

/** Filter for the list of entries. */
export const KINDS = ['all', 'income', 'expense'] as const
