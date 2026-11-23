import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { mockApi, paginated } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

import { pageTitle } from '@/lib/pageTitle'

const question = {
  id: 4,
  title: 'Yellow leaves on beans?',
  topics: ['crops'],
  language: 'en',
  author: { name: 'Aline U.', expert_field: null },
  mine: false,
  answer_count: 0,
  created_at: '2026-11-23T08:00:00Z',
  last_activity_at: '2026-11-23T08:00:00Z',
}

describe('page titles and focus after navigation (WCAG 2.4.2, 2.4.3)', () => {
  it('formats titles', () => {
    expect(pageTitle('  Orders \n')).toBe('Orders · AgriLink Rwanda')
    expect(pageTitle('')).toBe('AgriLink Rwanda')
    expect(pageTitle(null)).toBe('AgriLink Rwanda')
  })

  it('names the page after its heading and moves focus to it after a link is followed', async () => {
    const user = userEvent.setup()
    mockApi({
      'GET /auth/me/': [403, {}],
      'GET /community/questions/': [200, paginated([question])],
      'GET /community/questions/4/': [200, { ...question, body: 'After rain.', answers: [] }],
    })
    renderRoute('/community')

    const link = await screen.findByRole('link', { name: 'Yellow leaves on beans?' })
    await waitFor(() => expect(document.title).toBe('Community · AgriLink Rwanda'))
    // The first load doesn't move focus (it would interrupt the page's own focus order).
    expect(document.activeElement).toBe(document.body)

    await user.click(link)
    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'Yellow leaves on beans?',
    })
    await waitFor(() => expect(heading).toHaveFocus())
    expect(document.title).toBe('Yellow leaves on beans? · AgriLink Rwanda')
  })
})

describe('focus is never taken from the user', () => {
  it('leaves focus where the user put it while the next page is still loading', async () => {
    const user = userEvent.setup()
    let release: () => void = () => {}
    const slow = new Promise<void>((resolve) => (release = resolve))
    const { spy } = mockApi({
      'GET /auth/me/': [403, {}],
      'GET /community/questions/': [200, paginated([question])],
      'GET /community/questions/4/': [200, { ...question, body: 'After rain.', answers: [] }],
    })
    // Hold the question's response back so the new page stays in its loading state.
    const respond = spy.getMockImplementation()!
    spy.mockImplementation(async (input, init) => {
      if (String(input).includes('/community/questions/4/')) await slow
      return respond(input, init)
    })
    renderRoute('/community')

    await user.click(await screen.findByRole('link', { name: 'Yellow leaves on beans?' }))
    await screen.findByText('Loading…')
    await user.tab() // the user moves on before the heading exists
    const chosen = document.activeElement
    expect(chosen).not.toBe(document.body)

    release()
    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'Yellow leaves on beans?',
    })
    expect(heading).not.toHaveFocus()
    expect(document.activeElement).toBe(chosen)
  })
})
