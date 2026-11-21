import { describe, expect, it } from 'vitest'

import { addDays, formatCalendarDate, formatKigaliDateTime, formatRWF, kigaliToday } from './format'

describe('formatRWF', () => {
  it('formats decimal strings from the API as whole Rwandan francs', () => {
    const text = formatRWF('150000.00')
    expect(text).toContain('RWF')
    expect(text.replace(/\D/g, '')).toBe('150000')
  })

  it('returns a dash for invalid input instead of NaN', () => {
    expect(formatRWF('not-a-number')).toBe('—')
  })

  it('keeps recorded fractions visible instead of rounding them away', () => {
    expect(formatRWF('15000.50').replace(/[^\d.]/g, '')).toBe('15000.50')
  })
})

describe('calendar dates', () => {
  it("uses Kigali's date, not the browser's or UTC's", () => {
    // 22:30 UTC on 31 Dec is already 1 Jan in Kigali.
    expect(kigaliToday(new Date('2026-12-31T22:30:00Z'))).toBe('2027-01-01')
    expect(kigaliToday(new Date('2026-12-31T21:30:00Z'))).toBe('2026-12-31')
  })

  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-29', 6)).toBe('2027-01-04')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('formats a calendar date without shifting the day', () => {
    expect(formatCalendarDate('2026-11-21')).toMatch(/21/)
    expect(formatCalendarDate('garbage')).toBe('—')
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
