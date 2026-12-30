import { afterEach, describe, expect, it } from 'vitest'

import { formatCalendarDate, formatKigaliDateTime, formatRWF } from '@/lib/format'

import i18n from '.'
import en from './locales/en.json'
import rw from './locales/rw.json'
import { serverLabel, serverName } from './serverNames'

type Tree = { [key: string]: string | Tree }

function flatten(tree: Tree, prefix = ''): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [[prefix + key, value] as [string, string]]
      : flatten(value, `${prefix}${key}.`),
  )
}

const placeholders = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort()

describe('Kinyarwanda texts', () => {
  const english = flatten(en)
  const kinyarwanda = new Map(flatten(rw))

  it('has every text the English version has, and no others', () => {
    expect([...kinyarwanda.keys()].sort()).toEqual(english.map(([key]) => key).sort())
    expect([...kinyarwanda].filter(([, text]) => !text.trim())).toEqual([])
  })

  it('keeps the same placeholders', () => {
    const different = english.filter(
      ([key, text]) =>
        placeholders(text).join() !== placeholders(kinyarwanda.get(key) ?? '').join(),
    )
    expect(different).toEqual([])
  })
})

describe('Kinyarwanda dates and numbers', () => {
  it('uses Kinyarwanda day and month names whatever the browser knows', () => {
    expect(formatCalendarDate('2026-12-30', 'rw', { dateStyle: 'full' })).toBe(
      'Kuwa Gatatu, 30 Ukuboza 2026',
    )
    expect(formatCalendarDate('2026-01-05', 'rw')).toBe('5 Mutarama 2026')
    // Already the next month in Kigali.
    expect(formatKigaliDateTime('2026-01-31T22:30:00Z', 'rw')).toMatch(/^1 Gashyantare 2026/)
  })

  it('writes money the same way in both languages', () => {
    expect(formatRWF('15000.50', 'rw')).toBe(formatRWF('15000.50', 'en'))
  })
})

describe('names sent by the server', () => {
  afterEach(() => i18n.changeLanguage('en'))

  it('translates shared names and leaves names people typed', async () => {
    expect(serverName('Maize')).toBe('Maize')
    expect(serverLabel('Cattle #015')).toBe('Cattle #015')
    await i18n.changeLanguage('rw')
    expect(serverName('Maize')).toBe('Ibigori')
    expect(serverName('Moringa')).toBe('Moringa')
    expect(serverLabel('Cattle #015')).toBe('Inka #015')
    expect(serverLabel('Climbing beans (local) · Plot 1')).toBe(
      "Ibishyimbo by'imishingiriro (local) · Plot 1",
    )
    expect(serverLabel('Teaching plot')).toBe('Teaching plot')
  })
})
