import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { makeUser } from '@/test/fixtures'
import { mockApi, paginated, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

import type { AdminAccount, AdminCooperative, MonitoringOverview, ReviewItem } from './api'

const overview: MonitoringOverview = {
  generated_at: '2026-12-24T10:00:00Z',
  system: {
    version: '0.1.0',
    database_latency_ms: 1.4,
    database_size_bytes: 12 * 1024 ** 2,
    debug: true,
    email_provider: 'console',
    media_storage: 'local',
    registration_restricted: false,
  },
  users: {
    total: 14,
    pending: 1,
    new_last_7_days: 3,
    signed_in_last_30_days: 9,
    unconfirmed_email: 2,
    deactivated: 0,
    administrators: 1,
    by_role: { farmer: 8, buyer: 4, supplier: 1, transporter: 1 },
  },
  signups: [
    { date: '2026-12-23', count: 1 },
    { date: '2026-12-24', count: 2 },
  ],
  farms: {
    total: 6,
    new_last_7_days: 1,
    by_type: { crop: 1, livestock: 2, mixed: 3 },
    growing_cycles: 5,
    tracked_animals: 7,
    animal_batches: 2,
  },
  marketplace: {
    shops: { total: 4, not_reviewed: 0, suspended: 0 },
    published_listings: 11,
    inquiries_waiting: 1,
    orders: { confirmed: 1, fulfilled: 1, completed: 3, cancelled: 0 },
  },
  transport: {
    providers: { total: 2, not_reviewed: 1, suspended: 0 },
    open_requests: 1,
    total_requests: 4,
  },
  community: { published_articles: 3, questions: 6, open_reports: 2 },
  cooperatives: {
    approved: 5,
    new_last_7_days: 2,
    pending: 0,
    suspended: 1,
    members: 48,
    centres: 7,
    districts: 3,
  },
}

const account: AdminAccount = {
  id: 7,
  full_name: 'Eric Mugisha',
  email: 'eric@example.com',
  email_verified: true,
  phone_number: '+250788123456',
  roles: ['farmer'],
  farms: [],
  approval_status: 'pending',
  is_active: false,
  is_system_admin: false,
  date_joined: '2026-12-23T08:00:00Z',
  last_login: null,
}

const cooperative: AdminCooperative = {
  id: 5,
  name: 'Abahuzamugambi',
  description: '',
  district: 'Musanze',
  province: 'Northern Province',
  address: '',
  registration_number: 'RCA/123',
  status: 'approved',
  applicant: {
    full_name: 'Eric Mugisha',
    email: 'eric@example.com',
    email_verified: true,
    phone_number: '',
  },
  decided_by: 'Sys Admin',
  decided_at: '2026-12-22T08:00:00Z',
  decision_note: '',
  suspended: false,
  members: 31,
  managers: 2,
  join_requests: 4,
  centres: 6,
  announcements: 9,
  created_at: '2026-12-20T08:00:00Z',
}

const signedIn = (isAdmin: boolean): Routes => ({
  'GET /auth/me/': [200, makeUser({ is_system_admin: isAdmin })],
  'GET /farms/?page_size=100': [200, paginated([])],
  'GET /monitoring/overview/': [200, overview],
})

describe('system administrator portal', () => {
  it('has its own navigation, without the farmer pages', async () => {
    mockApi(signedIn(true))
    renderRoute('/system')

    expect(await screen.findByText('3 new in 7 days · 9 signed in within 30 days')).toBeVisible()
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: /Registrations 1/ })).toHaveAttribute(
      'href',
      '/system/registrations',
    )
    expect(within(nav).getByRole('link', { name: 'Registered farms' })).toBeInTheDocument()
    for (const name of ['Crop Farms', 'Livestock Farms', 'Marketplace', 'Transport']) {
      expect(within(nav).queryByRole('link', { name })).not.toBeInTheDocument()
    }
    const attention = screen.getByRole('region', { name: 'Needs attention' })
    expect(within(attention).getByRole('link', { name: 'Review' })).toHaveAttribute(
      'href',
      '/system/registrations',
    )
    expect(within(attention).queryByText('Shops not reviewed yet')).not.toBeInTheDocument()
    expect(within(attention).getByRole('link', { name: 'Review companies' })).toHaveAttribute(
      'href',
      '/system/reviews?kind=transport',
    )
    expect(within(nav).getByRole('link', { name: /Reviews 1 waiting for review/ })).toHaveAttribute(
      'href',
      '/system/reviews',
    )
    const system = screen.getByRole('region', { name: 'System health' })
    expect(within(system).getByText('1.4 ms')).toBeInTheDocument()
  })

  it.each(['/', '/farms', '/farms/new', '/welcome', '/login'])(
    'sends administrators from %s to the portal',
    async (path) => {
      mockApi(signedIn(true))
      const { router } = renderRoute(path)

      await waitFor(() => expect(router.state.location.pathname).toBe('/system'))
    },
  )

  it.each([
    '/system',
    '/system/registrations',
    '/system/reviews',
    '/system/people',
    '/system/cooperatives',
    '/system/farms',
    '/system/report',
  ])('hides %s from other users and never requests its data', async (path) => {
    const { calls } = mockApi(signedIn(false))
    renderRoute(path)

    expect(await screen.findByRole('heading', { name: /page not found/i })).toBeInTheDocument()
    expect(calls.some((c) => c.path.startsWith('/monitoring'))).toBe(false)
  })

  it('approves a registration and refreshes the list', async () => {
    const user = userEvent.setup()
    let waiting = [account]
    const { calls } = mockApi({
      ...signedIn(true),
      'GET /monitoring/accounts/': () => [200, paginated(waiting)],
      'POST /monitoring/accounts/7/decision/': () => {
        waiting = []
        return [200, { detail: 'Account approved.' }]
      },
    })
    renderRoute('/system/registrations')

    await user.click(await screen.findByRole('button', { name: 'Approve Eric Mugisha' }))

    expect(await screen.findByText('Eric Mugisha was approved and can now sign in.')).toBeVisible()
    expect(await screen.findByText('No one is waiting for approval.')).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ decision: 'approve' })
  })

  it('explains when another administrator already decided', async () => {
    const user = userEvent.setup()
    mockApi({
      ...signedIn(true),
      'GET /monitoring/accounts/': [200, paginated([account])],
      'POST /monitoring/accounts/7/decision/': [409, { detail: 'Already decided.' }],
    })
    renderRoute('/system/registrations')

    await user.click(await screen.findByRole('button', { name: 'Reject Eric Mugisha' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Already decided.')
  })

  it('lists people with their farms', async () => {
    const approved: AdminAccount = {
      ...account,
      approval_status: 'approved',
      is_active: true,
      farms: [{ id: 3, name: 'Hill Farm', role: 'owner' }],
    }
    mockApi({
      ...signedIn(true),
      'GET /monitoring/accounts/': [200, paginated([approved])],
    })
    renderRoute('/system/people')

    const row = await screen.findByRole('row', { name: /Eric Mugisha/ })
    expect(row).toHaveTextContent('Hill Farm (Owner)')
    expect(row).toHaveTextContent('Confirmed')
  })

  it('lists cooperatives with totals and filters', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...signedIn(true),
      'GET /monitoring/cooperatives/': [200, paginated([cooperative])],
    })
    renderRoute('/system/cooperatives')

    const row = await screen.findByRole('row', { name: /Abahuzamugambi/ })
    for (const text of ['RCA/123', 'Musanze, Northern Province', 'Eric Mugisha', '31']) {
      expect(row).toHaveTextContent(text)
    }
    expect(screen.getByText('48')).toBeInTheDocument()
    expect(screen.getByText('2 new in 7 days · 3 districts')).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: 'Cooperatives' })).toHaveAttribute(
      'href',
      '/system/cooperatives',
    )

    await user.selectOptions(screen.getByLabelText('Show'), 'Suspended')
    await waitFor(() => {
      const query = new URLSearchParams(calls.at(-1)!.path.split('?')[1])
      expect([query.get('status'), query.get('suspended')]).toEqual(['approved', 'true'])
    })
  })

  it('suspends a cooperative after confirming, and lifts it again', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    let suspended = false
    const { calls } = mockApi({
      ...signedIn(true),
      'GET /monitoring/cooperatives/': () => [200, paginated([{ ...cooperative, suspended }])],
      'POST /monitoring/cooperatives/5/suspension/': (body) => {
        suspended = (body as { suspended: boolean }).suspended
        return [200, { detail: 'ok' }]
      },
    })
    renderRoute('/system/cooperatives')

    await user.click(await screen.findByRole('button', { name: 'Suspend Abahuzamugambi' }))
    expect(calls.some((c) => c.method === 'POST')).toBe(false) // cancelled
    confirm.mockReturnValue(true)
    await user.click(screen.getByRole('button', { name: 'Suspend Abahuzamugambi' }))
    expect(await screen.findByText('Abahuzamugambi was suspended.')).toBeVisible()

    await user.click(
      await screen.findByRole('button', { name: 'Lift the suspension of Abahuzamugambi' }),
    )
    expect(await screen.findByText('Abahuzamugambi is active again.')).toBeVisible()
    expect(calls.filter((c) => c.method === 'POST').map((c) => c.body)).toEqual([
      { suspended: true },
      { suspended: false },
    ])
  })

  it('explains when a cooperative was already suspended', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    mockApi({
      ...signedIn(true),
      'GET /monitoring/cooperatives/': [200, paginated([cooperative])],
      'POST /monitoring/cooperatives/5/suspension/': [409, { detail: 'Already suspended.' }],
    })
    renderRoute('/system/cooperatives')
    await user.click(await screen.findByRole('button', { name: 'Suspend Abahuzamugambi' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Already suspended.')
  })

  it('reports livestock, farms and crops', async () => {
    mockApi({
      ...signedIn(true),
      'GET /monitoring/report/': [
        200,
        {
          generated_at: '2026-12-24T10:00:00Z',
          farm_count: 2,
          livestock: [{ species: 'Chicken', animals: 0, in_batches: 1200, total: 1200 }],
          crops: [],
          districts: [
            { district: 'Huye', province: 'South', farms: 2, crop: 1, livestock: 0, mixed: 1 },
          ],
        },
      ],
    })
    renderRoute('/system/report')

    expect(await screen.findByRole('heading', { name: 'Livestock on farms (1,200)' })).toBeVisible()
    expect(screen.getByRole('row', { name: /Huye South/ })).toBeInTheDocument()
    expect(screen.getByText('Nothing recorded yet.')).toBeInTheDocument()
  })

  it('shows an error with a retry when the API fails', async () => {
    mockApi({ ...signedIn(true), 'GET /monitoring/overview/': [500, {}] })
    renderRoute('/system')

    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})

const shop: ReviewItem = {
  kind: 'shop',
  id: 5,
  name: 'Seeds Plus',
  description: 'Certified seed.',
  seller_type: 'supplier',
  vehicle_types: [],
  district: 'Musanze',
  province: 'Northern Province',
  owner: {
    full_name: 'Claudine Ineza',
    email: 'claudine@example.com',
    email_verified: true,
    phone_number: '',
  },
  reviewed: false,
  reviewed_at: null,
  reviewed_by: null,
  suspended: false,
  created_at: '2026-12-20T08:00:00Z',
  history: [],
}
const company: ReviewItem = {
  ...shop,
  kind: 'transport',
  id: 5, // the same number as the shop: ids are only unique per kind
  name: 'Fast Trucks',
  seller_type: null,
  vehicle_types: ['small_truck'],
}
const badge: Partial<ReviewItem> = {
  reviewed: true,
  reviewed_at: '2026-12-24T09:00:00Z',
  reviewed_by: 'Sys Admin',
  history: [
    {
      approved: true,
      note: 'Visited the store',
      decided_by: 'Sys Admin',
      decided_at: '2026-12-24T09:00:00Z',
    },
  ],
}

describe('reviews', () => {
  it('approves a company with a note and refreshes the list and counter', async () => {
    const user = userEvent.setup()
    let done = false
    const { calls } = mockApi({
      ...signedIn(true),
      'GET /monitoring/overview/': () => [
        200,
        {
          ...overview,
          transport: {
            ...overview.transport,
            providers: { total: 2, not_reviewed: done ? 0 : 1, suspended: 0 },
          },
        },
      ],
      'GET /monitoring/reviews/': () => [200, paginated(done ? [shop] : [company, shop])],
      'POST /monitoring/reviews/transport/5/decision/': () => {
        done = true
        return [200, { detail: 'Badge given.' }]
      },
    })
    renderRoute('/system/reviews')

    expect(await screen.findByText(/Small truck/)).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Open the public page of Seeds Plus' }),
    ).toHaveAttribute('href', '/market/sellers/5')
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(await within(nav).findByRole('link', { name: /Reviews 1 waiting/ })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Approve Fast Trucks' }))
    expect(calls.some((c) => c.method === 'POST')).toBe(false) // asks first
    await user.type(screen.getByLabelText(/^Note/), 'Checked the licence')
    await user.click(screen.getByRole('button', { name: 'Give the badge' }))

    expect(await screen.findByText('Fast Trucks now has the badge.')).toBeVisible()
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: /Fast Trucks/ })).not.toBeInTheDocument(),
    )
    await waitFor(() =>
      expect(within(nav).queryByRole('link', { name: /Reviews 1 waiting/ })).toBeNull(),
    )
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
      decision: 'approve',
      note: 'Checked the licence',
    })
  })

  it('shows who reviewed and when, and removes a badge without a note', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...signedIn(true),
      'GET /monitoring/reviews/': [200, paginated([{ ...shop, ...badge }])],
      'POST /monitoring/reviews/shop/5/decision/': [200, { detail: 'Badge removed.' }],
    })
    renderRoute('/system/reviews?status=reviewed')

    expect(await screen.findByText(/^Reviewed by Sys Admin on/)).toBeInTheDocument()
    await user.click(screen.getByText('1 decision'))
    expect(screen.getByText('Visited the store')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Remove the badge of Seeds Plus' }))
    await user.click(screen.getByRole('button', { name: 'Remove the badge' }))
    expect(await screen.findByText('The badge of Seeds Plus was removed.')).toBeVisible()
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ decision: 'remove', note: '' })
  })

  it('searches and filters on the server', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...signedIn(true),
      'GET /monitoring/reviews/': [200, paginated([])],
    })
    renderRoute('/system/reviews')

    expect(await screen.findByText('Nothing is waiting for review.')).toBeInTheDocument()
    await user.type(screen.getByRole('searchbox'), 'musanze{Enter}')
    await user.selectOptions(screen.getByLabelText('Type'), 'shop')
    await user.click(screen.getByRole('button', { name: 'Reviewed' }))

    expect(await screen.findByText('No shops or companies match.')).toBeInTheDocument()
    await waitFor(() =>
      expect(calls.at(-1)!.path).toBe(
        '/monitoring/reviews/?status=reviewed&kind=shop&q=musanze&page=1',
      ),
    )
  })

  it('shows the search from the address after a reload', async () => {
    mockApi({ ...signedIn(true), 'GET /monitoring/reviews/': [200, paginated([shop])] })
    renderRoute('/system/reviews?q=seeds')
    expect(await screen.findByRole('searchbox')).toHaveValue('seeds')
  })

  it('explains when another administrator already decided', async () => {
    const user = userEvent.setup()
    mockApi({
      ...signedIn(true),
      'GET /monitoring/reviews/': [200, paginated([shop])],
      'POST /monitoring/reviews/shop/5/decision/': [409, { detail: 'It already has the badge.' }],
    })
    renderRoute('/system/reviews')
    await user.click(await screen.findByRole('button', { name: 'Approve Seeds Plus' }))
    await user.click(screen.getByRole('button', { name: 'Give the badge' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('It already has the badge.')
  })
})
