import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { markActive } from '@/lib/activity'
import { makeUser } from '@/test/fixtures'
import { mockApi, paginated } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

const MINUTE = 60_000

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  markActive()
})
afterEach(() => vi.useRealTimers())

/** Jumps the clock, then lets the next check run (ticking through half an hour is slow). */
function pass(ms: number) {
  vi.setSystemTime(Date.now() + ms - 5_000)
  return act(() => vi.advanceTimersByTimeAsync(5_000))
}

async function openAccount() {
  let signedIn = true
  const api = mockApi({
    'GET /auth/me/': () => (signedIn ? [200, makeUser({ idle_timeout_seconds: 1800 })] : [403, {}]),
    'GET /auth/me/role-requests/': [200, []],
    'GET /farms/?page_size=100': [200, paginated([])],
    'POST /auth/logout/': () => {
      signedIn = false
      return [204]
    },
  })
  const view = renderRoute('/account')
  await screen.findByRole('button', { name: 'Sign out' })
  return { ...api, ...view, expire: () => (signedIn = false) }
}

const path = (router: { state: { location: { pathname: string } } }) =>
  router.state.location.pathname

describe('inactivity', () => {
  it('warns, then signs out and explains why', async () => {
    const { router, calls } = await openAccount()
    await pass(28 * MINUTE)
    expect(screen.queryByText(/less than a minute/)).not.toBeInTheDocument()
    await pass(1.2 * MINUTE)
    expect(screen.getByText(/less than a minute/)).toBeInTheDocument()

    await pass(MINUTE)
    await waitFor(() => expect(path(router)).toBe('/login'))
    expect(router.state.location.search).toBe('?next=%2Faccount')
    expect(await screen.findByText(/signed out because you were not active/)).toBeInTheDocument()
    expect(calls.some((c) => c.path === '/auth/logout/')).toBe(true)
  })

  it('stays signed in while the user is active, and tells the server', async () => {
    const { router, calls } = await openAccount()
    await pass(29.2 * MINUTE)
    const before = calls.length
    fireEvent.keyDown(document.body, { key: 'a' })
    expect(screen.queryByText(/less than a minute/)).not.toBeInTheDocument()
    await pass(10_000)
    const report = calls.slice(before).find((c) => c.path === '/auth/me/')!
    expect(Number(report.headers.get('X-Idle-Seconds'))).toBeLessThanOrEqual(10)

    await pass(20 * MINUTE)
    expect(path(router)).toBe('/account')
  })

  it('does not let the first movement after sleep revive the session', async () => {
    const { router } = await openAccount()
    // Asleep: the clock moves on but no timer runs.
    vi.setSystemTime(Date.now() + 2 * 24 * 60 * MINUTE)
    fireEvent.pointerMove(document.body)
    await waitFor(() => expect(path(router)).toBe('/login'))
  })

  it('counts activity in another tab', async () => {
    const { router } = await openAccount()
    await pass(20 * MINUTE)
    window.localStorage.setItem('agrilink.lastActive', String(Date.now()))
    await pass(20 * MINUTE)
    expect(path(router)).toBe('/account')
  })

  it('signs out when the server has already ended the session', async () => {
    const { router, expire } = await openAccount()
    expire()
    await pass(3 * MINUTE)
    fireEvent.keyDown(document.body, { key: 'a' })
    await pass(10_000)
    await waitFor(() => expect(path(router)).toBe('/login'))
  })
})
