import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { CurrentUser } from '@/features/auth/api'
import type { AdminCooperative } from '@/features/monitoring/api'
import { makeUser } from '@/test/fixtures'
import { mockApi, paginated, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

import type { Cooperative, CoopMember, CoopOverview, MyCooperatives, MyMembership } from './api'

const musanze = { id: 24, name: 'Musanze', province: 'Northern Province', province_id: 4 }

const membership = (overrides: Partial<MyMembership> = {}): MyMembership => ({
  cooperative_id: 5,
  name: 'Abahuzamugambi',
  district: 'Musanze',
  role: 'member',
  status: 'active',
  suspended: false,
  pending_requests: null,
  ...overrides,
})
const managed = membership({ role: 'manager', pending_requests: 2 })
const found: Cooperative = {
  id: 5,
  name: 'Abahuzamugambi',
  description: 'Potatoes',
  district: musanze,
  my_status: null,
}
const overview: CoopOverview = {
  cooperative: {
    id: 5,
    name: 'Abahuzamugambi',
    description: 'Potatoes',
    district: 24,
    district_detail: musanze,
    address: '',
    registration_number: '',
  },
  members: 3,
  managers: 1,
  pending_requests: 2,
  centres: 1,
  announcements: 4,
}
const aline: CoopMember = {
  id: 31,
  name: 'Aline Uwase',
  phone_number: '+250788000111',
  district: 'Musanze',
  role: 'member',
  status: 'active',
  requested_at: '2026-12-20T08:00:00Z',
  is_me: false,
}

function world(
  user: Partial<CurrentUser> = {},
  mine: Partial<MyCooperatives> = {},
  extra: Routes = {},
): Routes {
  return {
    'GET /auth/me/': [200, makeUser({ portals: ['user'], ...user })],
    'GET /farms/': [200, paginated([])],
    'GET /marketplace/notifications/': [
      200,
      { buying: 0, selling: 0, total: 0, orders: { buying: 0, selling: 0, total: 0 } },
    ],
    'GET /transport/notifications/': [200, { provider: 0, requester: 0, total: 0 }],
    'GET /community/me/': [200, { is_moderator: false, expert_field: null, open_reports: null }],
    'GET /cooperatives/mine/': [200, { memberships: [], applications: [], ...mine }],
    'GET /cooperatives/': [200, paginated([found])],
    'GET /cooperatives/5/manage/': [200, overview],
    'GET /locations/': (_, url) => [
      200,
      url.searchParams.get('parent')
        ? [{ id: 24, name: 'Musanze', level: 'district' }]
        : [{ id: 4, name: 'Northern Province', level: 'province' }],
    ],
    ...extra,
  }
}
const manager: Partial<CurrentUser> = { portals: ['user', 'coop'] }
const nav = () => screen.findByRole('navigation', { name: 'Main' })

async function pickDistrict(user: ReturnType<typeof userEvent.setup>, group: HTMLElement) {
  const province = within(group).getByLabelText('Province')
  await within(province).findByRole('option', { name: 'Northern Province' })
  await user.selectOptions(province, 'Northern Province')
  const district = within(group).getByLabelText('District')
  await within(district).findByRole('option', { name: 'Musanze' })
  await user.selectOptions(district, 'Musanze')
}

beforeEach(() => {
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})

describe('my cooperatives', () => {
  it('asks to join, after saying what managers will see', async () => {
    const user = userEvent.setup()
    let status: Cooperative['my_status'] = null
    const { calls } = mockApi(
      world(
        {},
        {},
        {
          'GET /cooperatives/': () => [200, paginated([{ ...found, my_status: status }])],
          'POST /cooperatives/5/join/': () => {
            status = 'pending'
            return [201, { detail: 'Request sent.' }]
          },
        },
      ),
    )
    renderRoute('/cooperatives')

    await user.click(await screen.findByRole('button', { name: 'Ask to join Abahuzamugambi' }))
    expect(
      screen.getByText(/managers will see your name, phone number and district\. They never see/),
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    expect(calls.some((c) => c.method === 'POST')).toBe(false) // a district is needed first

    await pickDistrict(user, screen.getByRole('group', { name: 'Your district' }))
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    expect(await screen.findByText('Waiting for a manager')).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ district: 24 })
  })

  it('searches by district and name on the server', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi(world())
    renderRoute('/cooperatives')

    await pickDistrict(user, await screen.findByRole('group', { name: 'Where' }))
    await user.type(screen.getByLabelText('Name'), 'huza')
    await user.click(screen.getByRole('button', { name: 'Search' }))
    await waitFor(() => {
      const last = calls.filter((c) => c.path.startsWith('/cooperatives/?')).at(-1)!
      const query = new URLSearchParams(last.path.split('?')[1])
      expect([query.get('district'), query.get('q')]).toEqual(['24', 'huza'])
    })
  })

  it('shows requests, applications and the way into the portal', async () => {
    mockApi(
      world(manager, {
        memberships: [
          managed,
          membership({ cooperative_id: 6, name: 'Second', status: 'pending' }),
        ],
        applications: [
          {
            id: 9,
            name: 'New Coop',
            status: 'rejected',
            decision_note: 'Add your number',
            created_at: '2026-12-20T08:00:00Z',
          },
        ],
      }),
    )
    renderRoute('/cooperatives')

    expect(await screen.findByRole('link', { name: 'Manage Abahuzamugambi' })).toHaveAttribute(
      'href',
      '/coop?coop=5',
    )
    expect(
      screen.getByRole('button', { name: 'Withdraw your request to Second' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Second' })).not.toBeInTheDocument()
    expect(screen.getByText(/Add your number/)).toBeInTheDocument()
  })

  it('reads announcements and collection centres', async () => {
    mockApi(
      world(
        {},
        {},
        {
          'GET /cooperatives/5/': [
            200,
            {
              ...found,
              address: 'Main road',
              my_role: 'member',
              centres: [
                {
                  id: 1,
                  name: 'Kinigi centre',
                  district: 24,
                  district_detail: musanze,
                  address: 'Market',
                },
              ],
            },
          ],
          'GET /cooperatives/5/announcements/': [
            200,
            paginated([
              {
                id: 1,
                title: 'Meeting',
                body: 'Friday at 10',
                created_at: '2026-12-20T08:00:00Z',
                updated_at: '2026-12-20T08:00:00Z',
              },
            ]),
          ],
        },
      ),
    )
    renderRoute('/cooperatives/5')

    expect(await screen.findByRole('heading', { name: 'Meeting' })).toBeInTheDocument()
    expect(screen.getByText('Kinigi centre')).toBeInTheDocument()
  })

  it('applies to register a cooperative', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi(world({}, {}, { 'POST /cooperatives/': [201, {}] }))
    const { router } = renderRoute('/cooperatives/new')

    await user.type(await screen.findByLabelText('Cooperative name'), 'Twitezimbere')
    await pickDistrict(user, screen.getByRole('group', { name: 'Location' }))
    await user.click(screen.getByRole('button', { name: 'Send application' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/cooperatives'))
    expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({
      name: 'Twitezimbere',
      district: 24,
    })
  })
})

describe('cooperative portal', () => {
  it('has its own menu and is offered in the portal switcher', async () => {
    const user = userEvent.setup()
    mockApi(world(manager, { memberships: [managed] }))
    const { router } = renderRoute('/overview')

    await user.selectOptions(await screen.findByLabelText('Switch portal'), 'Cooperative')
    expect(router.state.location.pathname).toBe('/coop')
    const menu = await nav()
    expect(
      await within(menu).findByRole('link', { name: /Members 2 waiting for your answer/ }),
    ).toHaveAttribute('href', '/coop/members')
    expect(within(menu).getByRole('link', { name: 'Collection centres' })).toBeInTheDocument()
    for (const name of ['Farm management', 'Farm finance', 'Marketplace', 'My cooperatives']) {
      expect(within(menu).queryByRole('link', { name })).not.toBeInTheDocument()
    }
    expect(await screen.findByText('1 manager')).toBeInTheDocument()
  })

  it.each(['/coop', '/coop/members', '/coop/centres', '/coop/announcements'])(
    'hides %s from ordinary members and requests nothing from it',
    async (path) => {
      const { calls } = mockApi(world({}, { memberships: [membership()] }))
      renderRoute(path)
      expect(await screen.findByRole('heading', { name: /page not found/i })).toBeInTheDocument()
      expect(calls.some((c) => c.path.includes('/manage/'))).toBe(false)
    },
  )

  it('keeps the chosen cooperative when someone manages several', async () => {
    const user = userEvent.setup()
    const second = membership({ ...managed, cooperative_id: 6, name: 'Second' })
    mockApi(
      world(
        manager,
        { memberships: [managed, second] },
        {
          'GET /cooperatives/6/manage/': [200, { ...overview, members: 88 }],
          'GET /cooperatives/6/manage/members/': [200, paginated([aline])],
        },
      ),
    )
    const { router } = renderRoute('/coop')

    await user.selectOptions(await screen.findByLabelText('Cooperative'), 'Second')
    expect(await screen.findByText('88')).toBeInTheDocument()
    await user.click(within(await nav()).getByRole('link', { name: /^Members/ }))
    expect(await screen.findByText('Aline Uwase')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?coop=6')
  })

  it('accepts a join request', async () => {
    const user = userEvent.setup()
    let waiting: CoopMember[] = [{ ...aline, status: 'pending' }]
    const { calls } = mockApi(
      world(
        manager,
        { memberships: [managed] },
        {
          'GET /cooperatives/5/manage/members/': () => [200, paginated(waiting)],
          'POST /cooperatives/5/manage/members/31/decision/': () => {
            waiting = []
            return [200, { detail: 'Accepted.' }]
          },
        },
      ),
    )
    renderRoute('/coop/members?status=pending')

    expect(await screen.findByText(/\+250788000111 · Musanze/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Accept Aline Uwase' }))
    expect(await screen.findByText('No one is waiting')).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ decision: 'approve' })
  })

  it('changes roles, removes members and explains a refusal by the server', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi(
      world(
        manager,
        { memberships: [managed] },
        {
          'GET /cooperatives/5/manage/members/': [200, paginated([aline])],
          'PATCH /cooperatives/5/manage/members/31/': [200, { ...aline, role: 'manager' }],
          'DELETE /cooperatives/5/manage/members/31/': [
            400,
            { detail: 'A cooperative needs a manager.' },
          ],
        },
      ),
    )
    renderRoute('/coop/members')

    await user.click(await screen.findByRole('button', { name: 'Make Aline Uwase a manager' }))
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ role: 'manager' }),
    )
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Remove Aline Uwase' })).toBeEnabled(),
    )
    await user.click(screen.getByRole('button', { name: 'Remove Aline Uwase' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('A cooperative needs a manager.')
  })

  it('writes an announcement', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi(
      world(
        manager,
        { memberships: [managed] },
        {
          'GET /cooperatives/5/announcements/': [200, paginated([])],
          'POST /cooperatives/5/manage/announcements/': [201, {}],
        },
      ),
    )
    renderRoute('/coop/announcements')

    await user.click(await screen.findByRole('button', { name: 'Write an announcement' }))
    await user.type(screen.getByLabelText('Title'), 'Meeting')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(calls.some((c) => c.method === 'POST')).toBe(false) // the message is missing
    await user.type(screen.getByLabelText('Message'), 'Friday')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
        title: 'Meeting',
        body: 'Friday',
      }),
    )
  })

  it('adds a collection centre', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi(
      world(
        manager,
        { memberships: [managed] },
        {
          'GET /cooperatives/5/manage/centres/': [200, paginated([])],
          'POST /cooperatives/5/manage/centres/': [201, {}],
        },
      ),
    )
    renderRoute('/coop/centres')

    await user.click(await screen.findByRole('button', { name: 'Add a centre' }))
    await user.type(screen.getByLabelText('Centre name'), 'Kinigi')
    await pickDistrict(user, screen.getByRole('group', { name: 'Location' }))
    await user.type(screen.getByLabelText('Address or landmark'), 'Market')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
        name: 'Kinigi',
        address: 'Market',
        district: 24,
      }),
    )
  })
})

describe('cooperative applications in the admin portal', () => {
  it('approves one with a note', async () => {
    const user = userEvent.setup()
    const application: AdminCooperative = {
      id: 9,
      name: 'Twitezimbere',
      description: '',
      district: 'Musanze',
      province: 'Northern Province',
      address: '',
      registration_number: 'RCA/123',
      status: 'pending',
      applicant: {
        full_name: 'Eric Mugisha',
        email: 'eric@example.com',
        email_verified: true,
        phone_number: '',
      },
      decided_by: null,
      decided_at: null,
      decision_note: '',
      suspended: false,
      members: 0,
      managers: 0,
      join_requests: 0,
      centres: 0,
      announcements: 0,
      created_at: '2026-12-20T08:00:00Z',
    }
    let waiting = [application]
    const { calls } = mockApi({
      'GET /auth/me/': [200, makeUser({ is_system_admin: true, portals: ['system'] })],
      'GET /monitoring/cooperatives/': () => [200, paginated(waiting)],
      'POST /monitoring/cooperatives/9/decision/': () => {
        waiting = []
        return [200, { detail: 'Cooperative approved.' }]
      },
    })
    renderRoute('/system/registrations?kind=cooperatives')

    await user.click(await screen.findByRole('button', { name: 'Approve Twitezimbere' }))
    await user.type(screen.getByRole('textbox'), 'Welcome')
    await user.click(screen.getByRole('button', { name: 'Approve the cooperative' }))

    expect(await screen.findByText('Twitezimbere was approved.')).toBeVisible()
    expect(await screen.findByText('No cooperative is waiting for approval.')).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
      decision: 'approve',
      note: 'Welcome',
    })
  })
})
