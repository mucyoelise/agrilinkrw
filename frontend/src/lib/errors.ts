import type { TFunction } from 'i18next'

import { ApiError } from './api'

export type FormErrors = {
  /** Message for the whole form (non-field errors, network, throttling). */
  form?: string
  /** First message per field, keyed by API field name. */
  fields: Record<string, string>
}

const NO_ERRORS: FormErrors = { fields: {} }

function first(value: unknown): string | undefined {
  if (typeof value === 'string') return value
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0]
  return undefined
}

/** Map a DRF error response (`{detail}` or `{field: [messages]}`) to form errors. */
export function toFormErrors(error: unknown, t: TFunction): FormErrors {
  if (!error) return NO_ERRORS
  if (!(error instanceof ApiError)) return { form: t('errors.network'), fields: {} }
  if (error.status === 429) return { form: t('errors.throttled'), fields: {} }
  if (error.status >= 500) return { form: t('errors.server'), fields: {} }
  if (error.status === 403 && !hasFieldErrors(error.body)) {
    return {
      form: first((error.body as { detail?: unknown })?.detail) ?? t('errors.forbidden'),
      fields: {},
    }
  }

  const fields: Record<string, string> = {}
  let form: string | undefined
  if (error.body && typeof error.body === 'object') {
    for (const [key, value] of Object.entries(error.body as Record<string, unknown>)) {
      const message = first(value)
      if (!message) continue
      if (key === 'detail' || key === 'non_field_errors') form = message
      else fields[key] = message
    }
  }
  if (!form && Object.keys(fields).length === 0) form = t('errors.unexpected')
  return { form, fields }
}

function hasFieldErrors(body: unknown): boolean {
  return !!body && typeof body === 'object' && Object.keys(body).some((k) => k !== 'detail')
}
