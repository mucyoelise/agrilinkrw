import { describe, expect, it } from 'vitest'

import i18n from '@/i18n'

import { ApiError } from './api'
import { toFormErrors } from './errors'

const t = i18n.t.bind(i18n)

describe('toFormErrors', () => {
  it('maps DRF field and detail errors', () => {
    const error = new ApiError(400, { email: ['Taken.', 'Other'], detail: 'Nope.' })
    expect(toFormErrors(error, t)).toEqual({ form: 'Nope.', fields: { email: 'Taken.' } })
  })

  it('maps non_field_errors to the form message', () => {
    expect(toFormErrors(new ApiError(400, { non_field_errors: ['Bad combo'] }), t).form).toBe(
      'Bad combo',
    )
  })

  it('handles network, throttling and server failures', () => {
    expect(toFormErrors(new TypeError('offline'), t).form).toMatch(/could not reach/i)
    expect(toFormErrors(new ApiError(429, {}), t).form).toMatch(/too many/i)
    expect(toFormErrors(new ApiError(500, 'oops'), t).form).toMatch(/our side/i)
  })

  it('returns no errors when there is no error', () => {
    expect(toFormErrors(null, t)).toEqual({ fields: {} })
  })
})
