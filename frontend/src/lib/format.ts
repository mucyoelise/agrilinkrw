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
 * RWF has no minor unit in everyday use, so whole francs are shown.
 */
export function formatRWF(amount: string | number, language = 'en'): string {
  const value = typeof amount === 'string' ? Number(amount) : amount
  if (!Number.isFinite(value)) return '—'
  return new Intl.NumberFormat(intlLocale(language), {
    style: 'currency',
    currency: CURRENCY,
    currencyDisplay: 'code',
    maximumFractionDigits: 0,
  }).format(value)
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
