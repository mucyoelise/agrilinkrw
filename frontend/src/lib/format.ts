/**
 * Locale-aware display helpers. Platform defaults: RWF currency, Africa/Kigali timezone.
 * Money values travel from the API as decimal strings; never do accounting with JS numbers.
 */
export const DISPLAY_TIME_ZONE = 'Africa/Kigali'
export const CURRENCY = 'RWF'

/** Map app language codes to BCP 47 locales that Intl understands for Rwanda. */
export function intlLocale(language: string): string {
  return language === 'rw' ? 'rw-RW' : 'en-RW'
}

/**
 * Format an amount in Rwandan francs. Accepts the API's decimal string (e.g. "15000.00").
 * RWF has no minor unit in everyday use, so whole amounts are shown without decimals; an amount
 * that was recorded with a fraction keeps its two decimals so the display never hides it.
 * Display only: totals are always computed by the API with exact decimals.
 */
export function formatRWF(amount: string | number, language = 'en'): string {
  const value = typeof amount === 'string' ? Number(amount) : amount
  if (!Number.isFinite(value)) return '—'
  const digits = Number.isInteger(value) ? 0 : 2
  return new Intl.NumberFormat(intlLocale(language), {
    style: 'currency',
    currency: CURRENCY,
    currencyDisplay: 'code',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

function parseIsoDate(isoDate: string): Date | null {
  const match = ISO_DATE.exec(isoDate)
  if (!match) return null
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  return Number.isNaN(date.getTime()) ? null : date
}

/** Today's calendar date in Kigali as `YYYY-MM-DD` (the format the API uses for dates). */
export function kigaliToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: DISPLAY_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

/** Calendar arithmetic on `YYYY-MM-DD` strings, independent of the browser's timezone. */
export function addDays(isoDate: string, days: number): string {
  const date = parseIsoDate(isoDate)
  if (!date) return isoDate
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/**
 * Format a calendar date (`YYYY-MM-DD`, no time) for display. Calendar dates are not instants,
 * so they are formatted in UTC to avoid shifting the day.
 */
export function formatCalendarDate(
  isoDate: string,
  language = 'en',
  options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' },
): string {
  const date = parseIsoDate(isoDate)
  if (!date) return '—'
  return new Intl.DateTimeFormat(intlLocale(language), { ...options, timeZone: 'UTC' }).format(date)
}

/** Format an ISO timestamp for display in Africa/Kigali time. */
export function formatKigaliDateTime(iso: string | Date, language = 'en'): string {
  const date = iso instanceof Date ? iso : new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(intlLocale(language), {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: DISPLAY_TIME_ZONE,
  }).format(date)
}
