import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { makeDashboard, makeFarm, makeMember, makeUser, meAsMember } from '@/test/fixtures'
import { mockApi, paginated, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

const me = makeUser({ id: 1 })
const signedIn: Routes = { 'GET /auth/me/': [200, me] }

const provinces = [
  { id: 1, name: 'Kigali City', level: 'province', parent: null, has_children: true },
  { id: 4, name: 'Northern Province', level: 'province', parent: null, has_children: true },
]
const northDistricts = [
  { id: 24, name: 'Musanze', level: 'district', parent: 4, has_children: true },
  { id: 25, name: 'Burera', level: 'district', parent: 4, has_children: false },
]
const musanzeSectors = [
  { id: 300, name: 'Muhoza', level: 'sector', parent: 24, has_children: false },
]

describe('farm list', () => {
  it('shows an empty state with a call to action', async () => {
    mockApi({ ...signedIn, 'GET /farms/?page_size=100': [200, paginated([])] })
    renderRoute('/farms')

    expect(await screen.findByText('You have no farms yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Register your first farm' })).toHaveAttribute(
      'href',
      '/farms/new',
    )
  })

  it('shows a retryable error when farms fail to load', async () => {
    mockApi({ ...signedIn, 'GET /farms/?page_size=100': [500, {}] })
    renderRoute('/farms')
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('lists farms with role and type, and switches farms from the header', async () => {
    const user = userEvent.setup()
    mockApi({
      ...signedIn,
      'GET /farms/?page_size=100': [
        200,
        paginated([
          makeFarm(),
          makeFarm({ id: 11, name: 'Inka Ranch', farm_type: 'livestock', my_role: 'worker' }),
        ]),
      ],
      'GET /farms/11/': [200, makeFarm({ id: 11, name: 'Inka Ranch', my_role: 'worker' })],
      'GET /farms/11/members/?page_size=100': [200, paginated([])],
      'GET /farms/11/dashboard/': [200, makeDashboard({ my_role: 'worker', finance: null })],
    })
    const { router } = renderRoute('/farms')

    const list = await screen.findByRole('list')
    expect(within(list).getByText('Inka Ranch')).toBeInTheDocument()
    expect(within(list).getByText('Livestock farm')).toBeInTheDocument()
    expect(within(list).getByText('Worker')).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Switch farm'), '11')
    await waitFor(() => expect(router.state.location.pathname).toBe('/farms/11'))
    expect(await screen.findByRole('heading', { name: 'Inka Ranch' })).toBeInTheDocument()
    expect(window.localStorage.getItem('agrilink.lastFarmId')).toBe('11')
  })
})

describe('farm registration', () => {
  const locationRoutes: Routes = {
    'GET /locations/?level=province': [200, provinces],
    'GET /locations/?parent=4': [200, northDistricts],
    'GET /locations/?parent=24': [200, musanzeSectors],
    'GET /locations/?parent=25': [200, []],
  }

  it('validates required fields before submitting', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...signedIn,
      ...locationRoutes,
      'GET /farms/?page_size=100': [200, paginated([])],
    })
    renderRoute('/farms/new')

    await user.click(await screen.findByRole('button', { name: 'Register farm' }))

    expect(screen.getByText('Choose a farm type.')).toBeInTheDocument()
    expect(screen.getAllByText('This field is required.')).toHaveLength(2) // name, district
    expect(calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it('cascades Rwanda locations and creates the farm', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...signedIn,
      ...locationRoutes,
      'GET /farms/?page_size=100': [200, paginated([])],
      'POST /farms/': [201, makeFarm({ id: 42, name: 'Green Hills' })],
      'GET /farms/42/members/?page_size=100': [
        200,
        paginated([makeMember(1, 'owner', meAsMember)]),
      ],
    })
    const { router } = renderRoute('/farms/new?first=1')

    expect(
      await screen.findByRole('heading', { name: 'Register your first farm' }),
    ).toBeInTheDocument()
    await user.type(screen.getByLabelText('Farm name'), 'Green Hills')
    await user.click(screen.getByRole('radio', { name: /crops and livestock/i }))

    const province = screen.getByLabelText('Province')
    await waitFor(() => expect(province).toBeEnabled())
    await user.selectOptions(province, '4')
    const district = screen.getByLabelText('District')
    await waitFor(() => expect(district).toBeEnabled())
    await user.selectOptions(district, '24')
    // Sector data exists for Musanze, so the optional sector select appears.
    const sector = await screen.findByLabelText(/^Sector/)
    await user.selectOptions(sector, '300')
    // Changing district clears the sector and hides it (no sector data for Burera).
    await user.selectOptions(district, '25')
    await waitFor(() => expect(screen.queryByLabelText(/^Sector/)).not.toBeInTheDocument())
    await user.selectOptions(district, '24')
    await user.selectOptions(await screen.findByLabelText(/^Sector/), '300')
    await user.type(screen.getByLabelText(/^Farm size/), '2.5')
    await user.click(screen.getByRole('button', { name: 'Register farm' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/farms/42'))
    expect(calls.find((c) => c.method === 'POST' && c.path === '/farms/')!.body).toEqual({
      name: 'Green Hills',
      farm_type: 'mixed',
      description: '',
      area_hectares: '2.5',
      district: 24,
      sector: 300,
      cell: null,
      village: null,
      location_details: '',
    })
  })

  it('shows location validation errors from the server', async () => {
    const user = userEvent.setup()
    mockApi({
      ...signedIn,
      ...locationRoutes,
      'GET /farms/?page_size=100': [200, paginated([])],
      'POST /farms/': [400, { sector: ['This sector is not in the selected district.'] }],
    })
    renderRoute('/farms/new')

    await user.type(await screen.findByLabelText('Farm name'), 'F')
    await user.click(screen.getByRole('radio', { name: /crop farm/i }))
    await waitFor(() => expect(screen.getByLabelText('Province')).toBeEnabled())
    await user.selectOptions(screen.getByLabelText('Province'), '4')
    await waitFor(() => expect(screen.getByLabelText('District')).toBeEnabled())
    await user.selectOptions(screen.getByLabelText('District'), '24')
    await user.selectOptions(await screen.findByLabelText(/^Sector/), '300')
    await user.click(screen.getByRole('button', { name: 'Register farm' }))

    expect(
      await screen.findByText('This sector is not in the selected district.'),
    ).toBeInTheDocument()
  })
})

describe('farm detail and members', () => {
  const ownerRoutes: Routes = {
    ...signedIn,
    'GET /farms/?page_size=100': [200, paginated([makeFarm()])],
    'GET /farms/10/': [200, makeFarm({ member_count: 2 })],
    'GET /farms/10/members/?page_size=100': [
      200,
      paginated([makeMember(1, 'owner', meAsMember), makeMember(2, 'worker')]),
    ],
  }

  it('lets owners edit, manage roles and add members', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...ownerRoutes,
      'POST /farms/10/members/': [201, makeMember(3, 'manager')],
    })
    renderRoute('/farms/10/settings')

    expect(await screen.findByRole('link', { name: 'Edit farm' })).toHaveAttribute(
      'href',
      '/farms/10/edit',
    )
    expect(await screen.findByLabelText('Role for Member 2')).toHaveValue('worker')
    expect(screen.getByRole('button', { name: 'Archive farm' })).toBeInTheDocument()
    // The sole owner is not offered a Leave action.
    expect(screen.queryByRole('button', { name: 'Leave' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument()

    const form = screen.getByRole('heading', { name: 'Add a member' }).closest('form')!
    expect(
      within(form)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Owner', 'Manager', 'Worker'])
    await user.type(within(form).getByLabelText('Email address'), 'new@example.com')
    await user.selectOptions(within(form).getByLabelText('Role'), 'manager')
    await user.click(within(form).getByRole('button', { name: 'Add member' }))

    expect(await screen.findByText('Member added.')).toBeInTheDocument()
    expect(calls.find((c) => c.path === '/farms/10/members/' && c.method === 'POST')!.body).toEqual(
      { email: 'new@example.com', role: 'manager' },
    )
  })

  it('shows the last-owner safeguard error from the server', async () => {
    const user = userEvent.setup()
    mockApi({
      ...ownerRoutes,
      'PATCH /farms/10/members/1/': [
        400,
        { role: ['A farm must keep at least one owner. Add another owner first.'] },
      ],
    })
    renderRoute('/farms/10/settings')

    await user.selectOptions(await screen.findByLabelText('Role for Aline Uwase'), 'worker')
    expect(await screen.findByRole('alert')).toHaveTextContent(/at least one owner/)
  })

  it('shows workers a read-only view where they can only leave', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { calls } = mockApi({
      ...signedIn,
      'GET /farms/?page_size=100': [200, paginated([makeFarm({ my_role: 'worker' })])],
      'GET /farms/10/': [200, makeFarm({ my_role: 'worker' })],
      'GET /farms/10/members/?page_size=100': [
        200,
        paginated([makeMember(5, 'owner'), makeMember(6, 'worker', meAsMember)]),
      ],
      'DELETE /farms/10/members/6/': [204],
    })
    const { router } = renderRoute('/farms/10/settings')

    expect(await screen.findByText('Member 5')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Edit farm' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Add a member' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Archive farm' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Leave' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/farms'))
    expect(calls.some((c) => c.method === 'DELETE' && c.path === '/farms/10/members/6/')).toBe(true)
  })

  it('managers can add workers only', async () => {
    mockApi({
      ...signedIn,
      'GET /farms/?page_size=100': [200, paginated([makeFarm({ my_role: 'manager' })])],
      'GET /farms/10/': [200, makeFarm({ my_role: 'manager' })],
      'GET /farms/10/members/?page_size=100': [
        200,
        paginated([makeMember(6, 'manager', meAsMember)]),
      ],
    })
    renderRoute('/farms/10/settings')

    const form = (await screen.findByRole('heading', { name: 'Add a member' })).closest('form')!
    expect(
      within(form)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Worker'])
    expect(screen.queryByRole('button', { name: 'Archive farm' })).not.toBeInTheDocument()
  })

  it('shows a not-found message for farms the user cannot access', async () => {
    mockApi({
      ...signedIn,
      'GET /farms/?page_size=100': [200, paginated([])],
      'GET /farms/99/': [404, { detail: 'Not found.' }],
    })
    renderRoute('/farms/99')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /not found, or you do not have access/,
    )
  })

  it('edits a farm', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...ownerRoutes,
      'GET /locations/?level=province': [200, provinces],
      'GET /locations/?parent=4': [200, northDistricts],
      'GET /locations/?parent=24': [200, []],
      'PATCH /farms/10/': (body) => [200, makeFarm(body as object)],
    })
    const { router } = renderRoute('/farms/10/edit')

    const name = await screen.findByLabelText('Farm name')
    expect(name).toHaveValue('Ubumwe Farm')
    await user.clear(name)
    await user.type(name, 'Ubumwe Cooperative Farm')
    await waitFor(() => expect(screen.getByLabelText('District')).toHaveValue('24'))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/farms/10/settings'))
    expect(calls.find((c) => c.method === 'PATCH')!.body).toMatchObject({
      name: 'Ubumwe Cooperative Farm',
      district: 24,
      farm_type: 'mixed',
    })
  })
})
