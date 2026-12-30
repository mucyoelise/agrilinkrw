import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { makeFarm, makeUser } from '@/test/fixtures'
import { mockApi, paginated, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

const farmer: Routes = {
  'GET /auth/me/': [200, makeUser({ portals: ['user'] })],
  'GET /farms/': [200, paginated([])],
  'GET /marketplace/notifications/': [
    200,
    { buying: 1, selling: 0, total: 1, orders: { buying: 0, selling: 2, total: 2 } },
  ],
  'GET /transport/notifications/': [200, { provider: 0, requester: 0, total: 0 }],
  'GET /community/me/': [200, { is_moderator: false, expert_field: null, open_reports: null }],
}

const openMenu = async () =>
  userEvent.click(await screen.findByRole('button', { name: /Open menu/ }))

describe('menu on phones', () => {
  beforeEach(() => {
    // jsdom has no matchMedia; no query matches, so the screen is narrower than a desktop.
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    return () => vi.unstubAllGlobals()
  })

  it('keeps the links behind the menu button and shows what is waiting', async () => {
    mockApi(farmer)
    renderRoute('/help')

    expect(await screen.findByRole('button', { name: /Open menu/ })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument()
    expect(
      await screen.findByRole('link', { name: /Notifications 3 waiting for you/ }),
    ).toHaveAttribute('href', '/notifications')

    await openMenu()
    const menu = screen.getByRole('dialog', { name: 'Menu' })
    // Not the logo: Safari would draw a focus ring around it.
    expect(menu).toHaveFocus()
    expect(within(menu).getByRole('link', { name: 'Help' })).toHaveAttribute('aria-current', 'page')
    expect(within(menu).getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
    expect(within(menu).getByLabelText('Language')).toBeInTheDocument()

    await userEvent.click(within(menu).getByRole('button', { name: 'Close menu' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('closes after choosing a page and stays closed when going back', async () => {
    mockApi(farmer)
    const { router } = renderRoute('/help')

    await openMenu()
    await userEvent.click(screen.getByRole('link', { name: 'My cooperatives' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/cooperatives'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await router.navigate(-1)
    expect(await screen.findByRole('heading', { level: 1, name: 'Help' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('switches between the portals of the account and offers no farms there', async () => {
    mockApi({
      ...farmer,
      'GET /auth/me/': [200, makeUser({ portals: ['user', 'transport', 'coop'] })],
      'GET /farms/': [
        200,
        paginated([makeFarm({ id: 1, name: 'Bean Fields', farm_type: 'crop' })]),
      ],
      'GET /cooperatives/mine/': [200, { memberships: [], applications: [] }],
    })
    const { router } = renderRoute('/help')

    await openMenu()
    const menu = within(screen.getByRole('dialog', { name: 'Menu' }))
    const toggle = menu.getByRole('button', { name: /Switch portal: Farmer/ })
    expect(menu.queryByRole('link', { name: 'Cooperative' })).not.toBeInTheDocument()
    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const list = within(document.getElementById(toggle.getAttribute('aria-controls')!)!)
    expect(
      list.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['Farmer', '/overview'],
      ['Transport company', '/transport/dashboard'],
      ['Cooperative', '/coop'],
    ])
    expect(list.getByRole('link', { name: 'Farmer' })).toHaveAttribute('aria-current', 'true')

    await userEvent.click(list.getByRole('link', { name: 'Cooperative' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/coop'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(window.localStorage.getItem('agrilink.portal.1')).toBe('coop')
  })

  it('has no portal switcher for an account with one portal', async () => {
    mockApi(farmer)
    renderRoute('/help')
    await openMenu()
    expect(screen.queryByRole('button', { name: /Switch portal/ })).not.toBeInTheDocument()
  })

  it('changes the language of the open menu and saves one choice at a time', async () => {
    let answer = () => {}
    const saved = new Promise<void>((resolve) => (answer = resolve))
    const { calls } = mockApi({
      ...farmer,
      'PATCH /auth/me/': async () => {
        await saved
        return [200, makeUser({ portals: ['user'], preferred_language: 'rw' })]
      },
    })
    renderRoute('/help')

    await openMenu()
    const english = screen.getByRole('button', { name: 'English' })
    const kinyarwanda = screen.getByRole('button', { name: 'Ikinyarwanda' })
    expect(english).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(kinyarwanda)
    expect(kinyarwanda).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Sohoka' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: "Ahantu h'ubworozi" })).toBeInTheDocument()
    await waitFor(() => expect(english).toBeDisabled())

    answer()
    await waitFor(() => expect(english).toBeEnabled())
    expect(kinyarwanda).toHaveAttribute('aria-pressed', 'true')
    expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(1)
  })

  it('offers visitors the marketplace, sign-in and registration', async () => {
    mockApi({ 'GET /auth/me/': [403, { detail: 'Authentication credentials were not provided.' }] })
    renderRoute('/does-not-exist')

    await openMenu()
    const nav = within(screen.getByRole('navigation', { name: 'Main' }))
    expect(nav.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/market',
      '/login',
      '/register',
    ])
  })
})
