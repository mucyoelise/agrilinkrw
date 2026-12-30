import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import type { CurrentUser } from '@/features/auth/api'
import type { Farm } from '@/features/farms/api'
import { makeDashboard, makeFarm, makeSummary, makeTransaction, makeUser } from '@/test/fixtures'
import { mockApi, paginated, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

const crop = makeFarm({ id: 1, name: 'Bean Fields', farm_type: 'crop' })
const cattle = makeFarm({ id: 2, name: 'Inka Ranch', farm_type: 'livestock' })
const mixed = makeFarm({ id: 3, name: 'Both Farm', farm_type: 'mixed' })
const ALL = [crop, cattle, mixed]

/** Signed-in user; the farm list answers the farm_type filter like the API does. */
function world(user: Partial<CurrentUser> = {}, farms: Farm[] = ALL): Routes {
  const routes: Routes = {
    'GET /auth/me/': [200, makeUser({ portals: ['user'], ...user })],
    'GET /farms/': (_, url) => {
      const types = url.searchParams.get('farm_type')?.split(',')
      return [200, paginated(farms.filter((f) => !types || types.includes(f.farm_type)))]
    },
    'GET /marketplace/notifications/': [
      200,
      { buying: 1, selling: 0, total: 1, orders: { buying: 0, selling: 2, total: 2 } },
    ],
    'GET /transport/notifications/': [200, { provider: 4, requester: 1, total: 5 }],
    'GET /community/me/': [200, { is_moderator: false, expert_field: null, open_reports: null }],
    'GET /finance/summary/': [200, makeSummary()],
    'GET /finance/transactions/': [200, paginated([])],
    'GET /transport/requests/': [200, paginated([])],
  }
  for (const farm of farms) {
    routes[`GET /farms/${farm.id}/`] = [200, farm]
    routes[`GET /farms/${farm.id}/dashboard/`] = [200, makeDashboard()]
    routes[`GET /farms/${farm.id}/plots/`] = [200, paginated([])]
    routes[`GET /farms/${farm.id}/animals/`] = [200, paginated([])]
    routes[`GET /farms/${farm.id}/care-reminders/`] = [200, []]
  }
  return routes
}

const mainNav = () => screen.findByRole('navigation', { name: 'Main' })
const linkNames = (nav: HTMLElement) =>
  within(nav)
    .getAllByRole('link')
    .map((link) => link.textContent.replace(/\s*\d.*$/, '').trim())

const FULL_MENU = [
  'Overview',
  'Crop Farms',
  'Livestock Farms',
  'Farm finance',
  'Marketplace',
  'Messages',
  'Orders',
  'Transport',
  'Community',
  'My cooperatives',
  'Account',
  'Help',
]
const both = { roles: ['farmer', 'transporter'], portals: ['user', 'transport'] } as const
const dual: Partial<CurrentUser> = { roles: [...both.roles], portals: [...both.portals] }

describe('user portal menu', () => {
  it('lists the sections in order for a farmer without any farm', async () => {
    mockApi(world({}, []))
    const { router } = renderRoute('/')

    expect(linkNames(await mainNav())).toEqual(FULL_MENU)
    // Notifications are the bell in the top bar, not a link in the menu.
    expect(
      await within(screen.getByRole('banner')).findByRole('link', {
        name: /Notifications \d+ waiting for you/,
      }),
    ).toHaveAttribute('href', '/notifications')
    expect(router.state.location.pathname).toBe('/overview')
    expect(screen.queryByLabelText('Switch portal')).not.toBeInTheDocument()
  })

  it('hides both farm sections from buyers without farms', async () => {
    mockApi(world({ roles: ['buyer'] }, []))
    renderRoute('/overview')
    expect(linkNames(await mainNav())).toEqual(
      FULL_MENU.filter((name) => name !== 'Crop Farms' && name !== 'Livestock Farms'),
    )
  })

  it('shows only the section that fits the farms of a team member without the role', async () => {
    mockApi(world({ roles: ['buyer'] }, [cattle]))
    renderRoute('/overview')
    const nav = await mainNav()
    expect(await within(nav).findByRole('link', { name: 'Livestock Farms' })).toBeInTheDocument()
    expect(within(nav).queryByRole('link', { name: 'Crop Farms' })).not.toBeInTheDocument()
  })
})

describe('farm sections', () => {
  it.each([
    ['/farm-management', 'Crop Farms', ['Bean Fields', 'Both Farm'], 'Inka Ranch', 'crop'],
    ['/livestock', 'Livestock Farms', ['Inka Ranch', 'Both Farm'], 'Bean Fields', 'livestock'],
  ])('%s lists only its own farms', async (path, title, shown, hidden, type) => {
    const { calls } = mockApi(world())
    renderRoute(path)

    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument()
    const list = await within(screen.getByRole('main')).findByRole('list')
    for (const name of shown) expect(within(list).getByText(name)).toBeInTheDocument()
    expect(within(list).queryByText(hidden)).not.toBeInTheDocument()
    expect(within(list).getByRole('link', { name: /Both Farm/ })).toHaveAttribute(
      'href',
      `/farms/3?section=${type}`,
    )
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(within(screen.getByRole('banner')).queryByRole('combobox', { name: /farm/i })).toBeNull()
    // The server does the filtering.
    expect(calls.map((c) => c.path)).toContain(`/farms/?farm_type=${type},mixed&page_size=100`)
  })

  it.each([
    ['/farm-management', 'Register a crop farm', 'crop', /^Crop farm/],
    ['/livestock', 'Register a livestock farm', 'livestock', /^Livestock farm/],
  ])('%s starts registration with the farm type set', async (path, button, type, radio) => {
    const user = userEvent.setup()
    mockApi({ ...world({}, []), 'GET /locations/': [200, []] })
    const { router } = renderRoute(path)

    await user.click(await screen.findByRole('link', { name: button }))
    expect(router.state.location.pathname + router.state.location.search).toBe(
      `/farms/new?type=${type}`,
    )
    expect(await screen.findByRole('radio', { name: radio })).toBeChecked()
  })

  it('shows a mixed farm with only the side it was opened from', async () => {
    mockApi(world())
    const first = renderRoute('/farms/3?section=crop')
    let nav = await screen.findByRole('navigation', { name: 'Both Farm sections' })
    expect(linkNames(nav)).toEqual(['Overview', 'Plots', 'Crops', 'Activities', 'Farm & team'])
    const quick = await screen.findByRole('region', { name: 'Record something' })
    expect(within(quick).getByRole('link', { name: 'Add a plot' })).toBeInTheDocument()
    expect(screen.queryByText('None registered yet')).not.toBeInTheDocument()
    first.unmount()

    renderRoute('/farms/3?section=livestock')
    nav = await screen.findByRole('navigation', { name: 'Both Farm sections' })
    expect(linkNames(nav)).toEqual(['Overview', 'Animals', 'Batches', 'Animal care', 'Farm & team'])
    expect(await screen.findByText('None registered yet')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Add a plot' })).not.toBeInTheDocument()
  })

  it('has an animal care page', async () => {
    mockApi(world())
    renderRoute('/farms/3/livestock/care')
    expect(await screen.findByText('Nothing is due')).toBeInTheDocument()
    const nav = await mainNav()
    expect(within(nav).getByRole('link', { name: 'Livestock Farms' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it.each([
    ['/farms', 'My farms'],
    ['/farms/1', 'Bean Fields'],
    ['/farms/3', 'Both Farm'],
    ['/farms/3/plots', 'Both Farm'],
    ['/farms/3/livestock', 'Both Farm'],
    ['/farms/2/livestock?tab=batches', 'Inka Ranch'],
    ['/farms/2/plots', 'Inka Ranch'],
    ['/farms/3/settings', 'Both Farm'],
    ['/farms/3/finance', 'Both Farm'],
  ])('old link %s still works', async (path, heading) => {
    mockApi(world())
    const { router } = renderRoute(path)
    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument()
    expect(router.state.location.pathname + router.state.location.search).toBe(path)
  })
})

describe('farm finance', () => {
  const worked = makeFarm({ id: 4, name: 'Job Farm', farm_type: 'crop', my_role: 'worker' })

  it('covers all my farms and filters by farm', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...world({}, [...ALL, worked]),
      'GET /finance/transactions/': [
        200,
        paginated([{ ...makeTransaction(), farm: { id: 1, name: 'Bean Fields' } }]),
      ],
    })
    renderRoute('/finance')

    const main = screen.getByRole('main')
    const filter = await within(main).findByLabelText('Farm')
    expect(within(filter).queryByRole('option', { name: 'Job Farm' })).not.toBeInTheDocument()
    expect(await within(main).findByText(/Bean Fields ·/)).toBeInTheDocument()
    expect(within(main).getByText(/Choose a farm above/)).toBeInTheDocument()

    await user.selectOptions(filter, '3')
    expect(await within(main).findByRole('link', { name: 'Record income' })).toHaveAttribute(
      'href',
      '/farms/3/finance/new?kind=income',
    )
    await waitFor(() =>
      expect(calls.some((c) => /^\/finance\/summary\/.*farm=3/.test(c.path))).toBe(true),
    )
  })

  it('filters by type of farm, then by a farm of that type', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi(world())
    const { router } = renderRoute('/finance')
    const main = within(screen.getByRole('main'))
    const type = await main.findByLabelText('Farm type')
    const farm = main.getByLabelText('Farm')
    const names = () =>
      within(farm)
        .getAllByRole('option')
        .map((option) => option.textContent)
    const asked = (text: string) =>
      waitFor(() => {
        for (const path of ['summary', 'transactions']) {
          const last = calls.filter((c) => c.path.startsWith(`/finance/${path}/`)).at(-1)
          expect(decodeURIComponent(last?.path ?? '')).toContain(text)
        }
      })

    await user.selectOptions(type, 'Livestock Farms')
    expect(names()).toEqual(['All livestock farms', 'Inka Ranch', 'Both Farm'])
    await asked('farm_type=livestock,mixed')
    expect(main.getByText(/Farms with both crops and animals/)).toBeInTheDocument()

    await user.selectOptions(farm, 'Both Farm')
    await asked('farm=3')

    // A mixed farm is of both types, so it stays chosen; a livestock farm does not.
    await user.selectOptions(type, 'Crop Farms')
    expect(farm).toHaveValue('3')
    await user.selectOptions(type, 'Livestock Farms')
    await user.selectOptions(farm, 'Inka Ranch')
    await user.selectOptions(type, 'Crop Farms')
    expect(farm).toHaveValue('')
    expect(names()).toEqual(['All crop farms', 'Bean Fields', 'Both Farm'])
    expect(router.state.location.search).toBe('?section=crop')
    await asked('farm_type=crop,mixed')
  })

  it('does not ask for the finance of a farm where I only work', async () => {
    const { calls } = mockApi(world({}, [crop, worked]))
    renderRoute('/finance?farm=4')
    expect(await screen.findByRole('alert')).toHaveTextContent(/can't see its finance/)
    expect(calls.some((c) => c.path.startsWith('/finance/'))).toBe(false)
  })
})

describe('notifications and help', () => {
  it('lists what the counters count', async () => {
    mockApi(world())
    renderRoute('/notifications')
    const main = screen.getByRole('main')
    expect(
      await within(main).findByRole('link', { name: /2 Sales that need your action/ }),
    ).toHaveAttribute('href', '/market/orders?role=selling')
    expect(within(main).getAllByRole('listitem')).toHaveLength(3) // no jobs: no transport portal
    expect(screen.getByRole('link', { name: /Notifications 4 waiting/ })).toBeInTheDocument()
  })

  // A farm's page has a <header> of its own inside <main>; the app's bar always comes first.
  const bell = (name: RegExp) =>
    within(screen.getAllByRole('banner')[0]).findByRole('link', { name })

  it('keeps the bell on every page, whatever the portal', async () => {
    mockApi(world({ ...dual }))
    const { router } = renderRoute('/overview')
    for (const path of [
      '/farms/1',
      '/finance',
      '/market',
      '/transport/dashboard',
      '/transport/requests?role=provider',
      '/community',
      '/account',
      '/does-not-exist',
    ]) {
      await router.navigate(path)
      // 1 message, 2 sales, 1 quote and 4 jobs: the same total in both portals.
      expect(await bell(/Notifications 8 waiting/)).toHaveAttribute('href', '/notifications')
    }
  })

  it('opens for transport companies without leaving their portal', async () => {
    mockApi(world({ roles: ['transporter'], portals: ['transport'] }, []))
    const { router } = renderRoute('/notifications')
    const main = screen.getByRole('main')
    expect(await within(main).findByRole('link', { name: /4 Transport jobs/ })).toHaveAttribute(
      'href',
      '/transport/requests?role=provider',
    )
    expect(router.state.location.pathname).toBe('/notifications')
    expect(within(await mainNav()).getByRole('link', { name: /^Jobs/ })).toBeInTheDocument()
  })

  it('lists join requests per cooperative for its managers', async () => {
    const membership = { district: 'Musanze', role: 'manager', status: 'active', suspended: false }
    mockApi({
      ...world({ portals: ['user', 'coop'] }),
      'GET /cooperatives/mine/': [
        200,
        {
          memberships: [
            { ...membership, cooperative_id: 5, name: 'Abahuje', pending_requests: 2 },
            { ...membership, cooperative_id: 6, name: 'Twisungane', pending_requests: 3 },
          ],
          applications: [],
        },
      ],
    })
    renderRoute('/notifications')
    const main = screen.getByRole('main')
    expect(
      await within(main).findByRole('link', { name: '2 Requests to join Abahuje' }),
    ).toHaveAttribute('href', '/coop/members?coop=5')
    expect(
      within(main).getByRole('link', { name: '3 Requests to join Twisungane' }),
    ).toHaveAttribute('href', '/coop/members?coop=6')
  })

  it('shows administrators what needs approval, from their own counters', async () => {
    const { calls } = mockApi({
      ...world({ is_system_admin: true, portals: ['system'] }),
      'GET /community/me/': [200, { is_moderator: true, expert_field: null, open_reports: 1 }],
      'GET /monitoring/overview/': [
        200,
        {
          users: { pending: 2, role_requests: 1 },
          cooperatives: { pending: 1 },
          marketplace: { shops: { not_reviewed: 1 } },
          transport: { providers: { not_reviewed: 1 } },
        },
      ],
    })
    renderRoute('/notifications')
    const main = screen.getByRole('main')
    expect(await within(main).findByRole('link', { name: /3 Accounts and role/ })).toHaveAttribute(
      'href',
      '/system/registrations',
    )
    expect(await bell(/Notifications 7 waiting/)).toBeInTheDocument()
    expect(calls.some((c) => c.path.startsWith('/marketplace/notifications'))).toBe(false)
  })

  it('does not claim to be up to date when a counter fails to load', async () => {
    mockApi({
      ...world(),
      'GET /marketplace/notifications/': [500, {}],
      'GET /transport/notifications/': [200, { provider: 0, requester: 0, total: 0 }],
    })
    renderRoute('/notifications')
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.queryByText('You are up to date')).not.toBeInTheDocument()
  })

  it('has a help page', async () => {
    mockApi(world())
    renderRoute('/help')
    expect(await screen.findByRole('link', { name: 'Open Livestock Farms' })).toHaveAttribute(
      'href',
      '/livestock',
    )
  })
})

describe('portal switcher', () => {
  it('switches portals and menus, and opens the last choice next time', async () => {
    const user = userEvent.setup()
    mockApi(world(dual))
    const first = renderRoute('/')

    const nav = await mainNav()
    expect(linkNames(nav)).toEqual(FULL_MENU)
    expect(within(nav).queryByRole('link', { name: /transport business/ })).not.toBeInTheDocument()
    const select = screen.getByLabelText('Switch portal')
    expect(select).toHaveDisplayValue('Farmer')

    await user.selectOptions(select, 'transport')
    await waitFor(() => expect(first.router.state.location.pathname).toBe('/transport/dashboard'))
    // The address changes first; the old menu stays until the new page has been downloaded.
    await waitFor(() =>
      expect(within(nav).queryByRole('link', { name: 'Livestock Farms' })).not.toBeInTheDocument(),
    )
    expect(within(await mainNav()).getByRole('link', { name: /^Jobs/ })).toBeInTheDocument()
    first.unmount()

    window.sessionStorage.clear() // a new tab
    const next = renderRoute('/')
    await waitFor(() => expect(next.router.state.location.pathname).toBe('/transport/dashboard'))
  })

  it('opens the last portal after sign-in, but a requested page wins', async () => {
    const user = userEvent.setup()
    window.localStorage.setItem('agrilink.portal.1', 'transport')
    async function signIn(path: string) {
      mockApi({
        ...world(dual),
        'GET /auth/me/': [403, {}],
        'POST /auth/login/': [200, makeUser(dual)],
      })
      const view = renderRoute(path)
      await user.type(await screen.findByLabelText('Email address'), 'aline@example.com')
      await user.type(screen.getByLabelText('Password'), 'secret-pass')
      await user.click(screen.getByRole('button', { name: 'Sign in' }))
      return view
    }
    const first = await signIn('/login')
    await waitFor(() => expect(first.router.state.location.pathname).toBe('/transport/dashboard'))
    first.unmount()
    const second = await signIn('/login?next=%2Flivestock')
    await waitFor(() => expect(second.router.state.location.pathname).toBe('/livestock'))
  })

  it('keeps the portal on shared pages', async () => {
    const { calls } = mockApi(world(dual))
    const jobs = renderRoute('/transport/requests?role=provider')
    await waitFor(() => expect(screen.getByLabelText('Switch portal')).toHaveValue('transport'))
    await jobs.router.navigate('/account')
    expect(screen.getByLabelText('Switch portal')).toHaveValue('transport')
    await jobs.router.navigate('/overview')
    await waitFor(() => expect(screen.getByLabelText('Switch portal')).toHaveValue('user'))
    await jobs.router.navigate('/transport/requests')
    await waitFor(() =>
      expect(calls.map((c) => c.path)).toContain(
        '/transport/requests/?role=requester&page_size=100',
      ),
    )
    expect(screen.getByLabelText('Switch portal')).toHaveValue('user')
  })

  it('ignores a remembered portal the account no longer has', async () => {
    window.localStorage.setItem('agrilink.portal.1', 'transport')
    mockApi(world())
    const { router } = renderRoute('/')
    await waitFor(() => expect(router.state.location.pathname).toBe('/overview'))
  })
})

describe('portal access', () => {
  const userPages = ['/overview', '/farm-management', '/livestock', '/finance']

  it.each(userPages)('sends admins from %s to the admin portal', async (path) => {
    mockApi(world({ is_system_admin: true, portals: ['system'] }))
    const { router } = renderRoute(path)
    await waitFor(() => expect(router.state.location.pathname).toBe('/system'))
    expect(screen.queryByLabelText('Switch portal')).not.toBeInTheDocument()
  })

  it.each(userPages)('sends transport companies from %s to their dashboard', async (path) => {
    mockApi(world({ roles: ['transporter'], portals: ['transport'] }, []))
    const { router } = renderRoute(path)
    await waitFor(() => expect(router.state.location.pathname).toBe('/transport/dashboard'))
    expect(screen.queryByLabelText('Switch portal')).not.toBeInTheDocument()
  })

  it.each([...userPages, '/notifications'])('asks visitors to sign in for %s', async (path) => {
    mockApi({ 'GET /auth/me/': [403, {}] })
    const { router } = renderRoute(path)
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
  })
})
