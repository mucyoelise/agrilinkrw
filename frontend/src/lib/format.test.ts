import { describe, expect, it } from 'vitest'

import { formatKigaliDateTime, formatRWF } from './format'

describe('formatRWF', () => {
  it('formats decimal strings from the API as whole Rwandan francs', () => {
    const text = formatRWF('150000.00')
    expect(text).toContain('RWF')
    expect(text.replace(/\D/g, '')).toBe('150000')
  })

  it('returns a dash for invalid input instead of NaN', () => {
    expect(formatRWF('not-a-number')).toBe('—')
  })
})

describe('formatKigaliDateTime', () => {
  it('displays UTC timestamps in Africa/Kigali time (UTC+2)', () => {
    // 22:30 UTC on 15 Jan is 00:30 on 16 Jan in Kigali.
    const text = formatKigaliDateTime('2026-01-15T22:30:00Z')
    expect(text).toMatch(/16/)
    expect(text).toMatch(/00:30|12:30\s?AM/i)
  })

  it('returns a dash for invalid dates', () => {
    expect(formatKigaliDateTime('nope')).toBe('—')
  })
})
