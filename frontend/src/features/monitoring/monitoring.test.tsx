import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { makeUser } from '@/test/fixtures'
import { mockApi, paginated, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

import type { AdminAccount, MonitoringOverview } from './api'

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
    for (const name of ['My farms', 'Marketplace', 'Transport']) {
      expect(within(nav).queryByRole('link', { name })).not.toBeInTheDocument()
    }
    const attention = screen.getByRole('region', { name: 'Needs attention' })
    expect(within(attention).getByRole('link', { name: 'Review' })).toHaveAttribute(
      'href',
      '/system/registrations',
    )
    expect(within(attention).queryByText('Shops not reviewed yet')).not.toBeInTheDocument()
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
    '/system/people',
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
