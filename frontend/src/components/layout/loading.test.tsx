import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { trackPageLoad } from '@/lib/pageLoading'
import { makeUser } from '@/test/fixtures'
import { mockApi, paginated, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

import { PageProgress } from './PageProgress'

const KEY = 'agrilink.returning'

/** Holds back the account check until `release` is called. */
function slowAccount(routes: Routes) {
  let release: () => void = () => {}
  const gate = new Promise<void>((resolve) => (release = resolve))
  const { spy } = mockApi(routes)
  const respond = spy.getMockImplementation()!
  spy.mockImplementation(async (input, init) => {
    if (String(input).includes('/auth/me/')) await gate
    return respond(input, init)
  })
  return () => release()
}

beforeEach(() => window.localStorage.clear())
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('opening the app', () => {
  it('shows returning users the opening screen, not the visitor menu', async () => {
    window.localStorage.setItem(KEY, '1')
    const release = slowAccount({
      'GET /auth/me/': [200, makeUser()],
      'GET /farms/': [200, paginated([])],
    })
    renderRoute('/account')

    expect(screen.getByText('AgriLink Rwanda')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument()
    release()
    expect(await screen.findByRole('heading', { level: 1, name: 'Account' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
  })

  it('explains a slow start', () => {
    vi.useFakeTimers()
    window.localStorage.setItem(KEY, '1')
    slowAccount({ 'GET /auth/me/': [200, makeUser()] })
    renderRoute('/account')
    expect(screen.queryByText(/is starting up/)).not.toBeInTheDocument()
    act(() => void vi.advanceTimersByTime(5_100))
    expect(screen.getByText(/is starting up/)).toBeInTheDocument()
  })

  it('shows visitors the home page without waiting', async () => {
    slowAccount({ 'GET /auth/me/': [403, {}] })
    renderRoute('/')
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
  })

  it('forgets a returning user once they are signed out', async () => {
    window.localStorage.setItem(KEY, '1')
    mockApi({ 'GET /auth/me/': [403, {}] })
    renderRoute('/')
    await screen.findByRole('heading', { level: 1 })
    await waitFor(() => expect(window.localStorage.getItem(KEY)).toBeNull())
  })
})

describe('moving between pages', () => {
  it('shows the progress line until the page is downloaded, also when that fails', async () => {
    const { container } = render(<PageProgress />)
    expect(container).toBeEmptyDOMElement()
    let fail: (reason: Error) => void = () => {}
    const page = trackPageLoad(() => new Promise((_, reject) => (fail = reject)))
    await waitFor(() => expect(container).not.toBeEmptyDOMElement())
    fail(new Error('offline'))
    await expect(page).rejects.toThrow('offline')
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })
})
