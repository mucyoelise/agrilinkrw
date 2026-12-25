import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { makeFarm, makeUser } from '@/test/fixtures'
import { mockApi, paginated, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

import type { PublicProvider, TransportDashboard, TransportRequestDetail } from './api'

const provinces: Routes = {
  'GET /locations/?level=province': [
    200,
    [{ id: 4, name: 'Northern Province', level: 'province', parent: null, has_children: true }],
  ],
  'GET /locations/?parent=4': [
    200,
    [
      { id: 24, name: 'Musanze', level: 'district', parent: 4, has_children: false },
      { id: 25, name: 'Burera', level: 'district', parent: 4, has_children: false },
    ],
  ],
}

const signedIn = (): Routes => ({
  'GET /auth/me/': [200, makeUser({ id: 2 })],
  'GET /farms/?page_size=100': [
    200,
    paginated([
      makeFarm({ id: 10, name: 'Ubumwe Farm', my_role: 'owner' }),
      makeFarm({ id: 11, name: 'Neighbour Farm', my_role: 'worker' }),
    ]),
  ],
  'GET /marketplace/notifications/': [200, { buying: 0, selling: 0, total: 0 }],
  'GET /transport/notifications/': [200, { provider: 0, requester: 1, total: 1 }],
  ...provinces,
})

const provider: PublicProvider = {
  id: 3,
  business_name: 'Musanze Movers',
  description: 'Pickups and small trucks.',
  base_district: { id: 24, name: 'Musanze' },
  service_districts: [
    { id: 24, name: 'Musanze' },
    { id: 25, name: 'Burera' },
  ],
  vehicle_types: ['car', 'small_truck'],
  max_load_kg: 3000,
  accepting_requests: true,
  reviewed: true,
  completed_jobs: 12,
}

function detail(overrides: Partial<TransportRequestDetail> = {}): TransportRequestDetail {
  return {
    id: 8,
    role: 'requester',
    counterpart: 'Musanze Movers',
    pickup_district: { id: 24, name: 'Musanze' },
    dropoff_district: { id: 25, name: 'Burera' },
    preferred_date: '2026-11-25',
    load_description: '20 bags of potatoes',
    status: 'quoted',
    quote_rwf: '25000.00',
    needs_action: true,
    created_at: '2026-11-23T08:00:00Z',
    updated_at: '2026-11-23T09:00:00Z',
    provider: { id: 3, business_name: 'Musanze Movers' },
    pickup_details: 'Kinigi market',
    dropoff_details: '',
    load_weight_kg: '2000.0',
    order: null,
    quote_note: 'Leaves at 7:00',
    quoted_at: '2026-11-23T09:00:00Z',
    scheduled_at: null,
    picked_up_at: null,
    delivered_at: null,
    closed_at: null,
    close_reason: '',
    events: [
      {
        id: 1,
        event: 'requested',
        by: 'me',
        from_status: '',
        to_status: 'requested',
        note: '',
        created_at: '2026-11-23T08:00:00Z',
      },
      {
        id: 2,
        event: 'quoted',
        by: 'provider',
        from_status: 'requested',
        to_status: 'quoted',
        note: '25000 RWF',
        created_at: '2026-11-23T09:00:00Z',
      },
    ],
    actions: ['accept', 'cancel'],
    finance: null,
    chat: 5,
    ...overrides,
  }
}

afterEach(() => vi.restoreAllMocks())

describe('transport directory', () => {
  it('lists providers for visitors, with the no-tracking note and filters', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      'GET /auth/me/': [403, {}],
      ...provinces,
      'GET /transport/providers/?page_size=50': [200, paginated([provider])],
      'GET /transport/providers/?vehicle=car&page_size=50': [200, paginated([provider])],
    })
    renderRoute('/transport')

    const card = await screen.findByRole('link', { name: /Musanze Movers/ })
    expect(card).toHaveAttribute('href', '/transport/providers/3')
    expect(within(card).getByText('Reviewed by AgriLink')).toBeInTheDocument()
    expect(within(card).getByText(/Serves 2 districts · based in Musanze/)).toBeInTheDocument()
    expect(screen.getByText(/no GPS or live vehicle tracking/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Offer transport' })).not.toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Vehicle'), 'car')
    await waitFor(() =>
      expect(calls.some((c) => c.path === '/transport/providers/?vehicle=car&page_size=50')).toBe(
        true,
      ),
    )
  })

  it('sends a request with districts, date and load', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...signedIn(),
      'GET /transport/providers/3/': [200, provider],
      'GET /transport/me/provider/': [404, { detail: 'Not found.' }],
      'GET /marketplace/orders/?role=buying&page_size=100': [200, paginated([])],
      'GET /marketplace/orders/?role=selling&page_size=100': [200, paginated([])],
      'POST /transport/providers/3/requests/': [201, detail({ status: 'requested' })],
      'GET /transport/requests/8/': [200, detail({ status: 'requested', actions: ['cancel'] })],
    })
    const { router } = renderRoute('/transport/providers/3')

    const box = await screen.findByRole('region', { name: 'Request transport' })
    await user.click(within(box).getByRole('button', { name: 'Send request' }))
    expect(within(box).getAllByText('This field is required.').length).toBeGreaterThan(0)
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0)

    const [pickup, dropoff] = within(box).getAllByRole('group')
    await user.selectOptions(within(pickup).getByLabelText('Province'), '4')
    await user.selectOptions(within(pickup).getByLabelText('District'), '24')
    await user.selectOptions(within(dropoff).getByLabelText('Province'), '4')
    await user.selectOptions(within(dropoff).getByLabelText('District'), '25')
    await user.type(within(box).getByLabelText(/^Pickup details/), 'Kinigi market')
    await user.type(within(box).getByLabelText('Preferred date'), '2099-01-15')
    await user.type(within(box).getByLabelText('What needs to be moved'), '20 bags of potatoes')
    await user.click(within(box).getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/transport/requests/8'))
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
      pickup_district: 24,
      pickup_details: 'Kinigi market',
      dropoff_district: 25,
      dropoff_details: '',
      preferred_date: '2099-01-15',
      load_description: '20 bags of potatoes',
      load_weight_kg: null,
      order: null,
    })
  })
})

describe('transport requests', () => {
  it('requester accepts the quote after confirming', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { calls } = mockApi({
      ...signedIn(),
      'GET /transport/requests/8/': [200, detail()],
      'POST /transport/requests/8/accept/': [
        200,
        detail({ status: 'scheduled', actions: ['cancel'] }),
      ],
    })
    renderRoute('/transport/requests/8')

    expect(await screen.findByText(/The provider sent a quote/)).toBeInTheDocument()
    expect(screen.getByText('Leaves at 7:00')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark as picked up' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Accept quote' }))
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/25,000/))
    await waitFor(() =>
      expect(calls.some((c) => c.path === '/transport/requests/8/accept/')).toBe(true),
    )
  })

  it('company negotiates in the chat and sends its quote there', async () => {
    const user = userEvent.setup()
    const providerView = detail({
      role: 'provider',
      counterpart: 'Aline U.',
      status: 'requested',
      quote_rwf: null,
      quote_note: '',
      actions: ['quote', 'decline'],
      chat: 5,
    })
    const { calls } = mockApi({
      ...signedIn(),
      'GET /transport/requests/8/': [200, providerView],
      'POST /transport/requests/8/quote/': [200, { ...providerView, status: 'quoted' }],
      'GET /transport/chats/?role=provider&page_size=100': [200, paginated([])],
      'GET /transport/chats/5/': [
        200,
        {
          id: 5,
          role: 'provider',
          counterpart: 'Aline U.',
          provider: {
            id: 3,
            business_name: 'Musanze Movers',
            accepting_requests: true,
            suspended: false,
          },
          unread: false,
          last_message_at: '2026-11-23T09:00:00Z',
          messages: [],
          requests: [providerView],
        },
      ],
    })
    const { router } = renderRoute('/transport/requests/8')

    expect(await screen.findByText('From Aline U.', { exact: false })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send a quote' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Decline request' })).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Negotiate in chat' }))
    expect(router.state.location.pathname).toBe('/messages/transport/5')
    expect(await screen.findByLabelText('Write a message')).toBeInTheDocument()

    await user.click(await screen.findByRole('button', { name: 'Send a quote' }))
    await user.click(screen.getByRole('button', { name: 'Send quote' }))
    expect(screen.getByText(/Enter an amount/i)).toBeInTheDocument()
    await user.type(screen.getByLabelText('Price for the job (RWF)'), '25000')
    await user.type(screen.getByLabelText(/^Quote note/), 'Leaves at 7:00')
    await user.click(screen.getByRole('button', { name: 'Send quote' }))
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
        price_rwf: '25000',
        note: 'Leaves at 7:00',
      }),
    )
  })

  it.each([
    ['requester', 'Quote received', 'Quote sent'],
    ['provider', 'Quote sent', 'Quote received'],
  ] as const)('labels a quoted request for the %s', async (role, shown, hidden) => {
    mockApi({
      ...signedIn(),
      'GET /transport/requests/8/': [200, detail({ role, status: 'quoted', events: [] })],
    })
    renderRoute('/transport/requests/8')
    expect(await screen.findByText(shown)).toBeInTheDocument()
    expect(screen.queryByText(hidden)).not.toBeInTheDocument()
  })

  it('records a delivered job in an owned farm only', async () => {
    const user = userEvent.setup()
    const delivered = detail({ status: 'delivered', needs_action: false, actions: ['finance'] })
    const { calls } = mockApi({
      ...signedIn(),
      'GET /transport/requests/8/': [200, delivered],
      'POST /transport/requests/8/finance/': [200, delivered],
    })
    renderRoute('/transport/requests/8')

    const section = await screen.findByRole('region', { name: 'Farm finance' })
    expect(within(section).getByText(/as an expense/)).toBeInTheDocument()
    const select = await within(section).findByLabelText('Farm')
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Ubumwe Farm'])
    await user.click(within(section).getByRole('button', { name: 'Record in finance' }))
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ farm: 10 }))
  })

  it('shows the nav badge for requests waiting for me', async () => {
    mockApi({
      ...signedIn(),
      'GET /transport/requests/?role=requester&page_size=100': [200, paginated([detail()])],
    })
    renderRoute('/transport/requests')
    expect(
      await screen.findByRole('link', { name: /Musanze → Burera \(needs your action\)/ }),
    ).toHaveAttribute('href', '/transport/requests/8')
    const nav = screen.getByRole('navigation', { name: 'Main' })
    await waitFor(() =>
      expect(
        within(nav).getByRole('link', { name: /Transport 1 needs your action/ }),
      ).toBeVisible(),
    )
  })
})

const dashboard: TransportDashboard = {
  provider: {
    id: 3,
    business_name: 'Musanze Movers',
    description: '',
    base_district: 24,
    base_district_name: 'Musanze',
    service_districts: [24],
    service_district_names: [{ id: 24, name: 'Musanze' }],
    vehicle_types: ['car'],
    max_load_kg: null,
    accepting_requests: true,
    review_status: 'not_reviewed',
    suspended: false,
    created_at: '2026-12-01T08:00:00Z',
  },
  counts: { requested: 2, quoted: 0, scheduled: 1, picked_up: 0, delivered: 9 },
  delivered_last_30_days: 4,
  value_last_30_days_rwf: '125000.00',
  to_do: [detail({ role: 'provider', counterpart: 'Aline U.', status: 'requested' })],
}

const company = (): Routes => ({
  ...signedIn(),
  'GET /auth/me/': [200, makeUser({ id: 2, roles: ['transporter'] })],
  'GET /transport/notifications/': [200, { provider: 3, requester: 0, total: 3 }],
  'GET /transport/me/dashboard/': [200, dashboard],
})

describe('transport company portal', () => {
  it.each(['/', '/farms', '/welcome', '/login'])(
    'opens the company dashboard from %s, without farm pages',
    async (path) => {
      mockApi(company())
      const { router } = renderRoute(path)

      expect(await screen.findByRole('heading', { name: 'Musanze Movers' })).toBeInTheDocument()
      expect(router.state.location.pathname).toBe('/transport/dashboard')
      const nav = screen.getByRole('navigation', { name: 'Main' })
      expect(await within(nav).findByRole('link', { name: /Jobs 3/ })).toBeInTheDocument()
      expect(within(nav).queryByRole('link', { name: 'Farm management' })).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: /Musanze → Burera/ })).toHaveAttribute(
        'href',
        '/transport/requests/8',
      )
    },
  )

  it('asks a new company to set up its profile', async () => {
    mockApi({ ...company(), 'GET /transport/me/dashboard/': [404, {}] })
    renderRoute('/transport/dashboard')

    expect(await screen.findByRole('link', { name: 'Create company profile' })).toHaveAttribute(
      'href',
      '/transport/provider',
    )
  })

  it('stops new requests', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...company(),
      'PATCH /transport/me/provider/': [200, dashboard.provider],
    })
    renderRoute('/transport/dashboard')

    await user.click(await screen.findByRole('button', { name: 'Stop new requests' }))
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ accepting_requests: false }),
    )
  })

  it('preselects the company role when registering from the transport page', async () => {
    mockApi({ 'GET /auth/me/': [403, {}] })
    renderRoute('/register?role=transporter')

    expect(await screen.findByRole('checkbox', { name: /Transport company/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Farmer/ })).not.toBeChecked()
  })
})

describe('choosing transport for a sale', () => {
  const order = {
    id: 5,
    role: 'seller',
    counterpart: 'Eric M.',
    listing: 50,
    inquiry: 9,
    title: 'Irish potatoes',
    category: 'crop_produce',
    unit: 'kg',
    quantity: '40.000',
    unit_price_rwf: '430.00',
    total_rwf: '17200.00',
    status: 'confirmed',
    paid_offline: false,
    needs_action: false,
    created_at: '2026-11-22T09:00:00Z',
    updated_at: '2026-11-22T09:00:00Z',
    terms: '',
    events: [],
    actions: [],
    finance: null,
    listing_district: { id: 24, name: 'Musanze', province: 4 },
  }

  it('goes from the order to a company with the request filled in', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...signedIn(),
      'GET /marketplace/orders/5/': [200, order],
      'GET /marketplace/orders/': [200, paginated([order])],
      'GET /transport/requests/': [200, paginated([])],
      'GET /transport/providers/': [200, paginated([provider])],
      'GET /transport/providers/3/': [200, provider],
      'GET /transport/me/provider/': [404, {}],
      'POST /transport/providers/3/requests/': [201, detail({ status: 'requested' })],
      'GET /transport/requests/8/': [200, detail({ status: 'requested' })],
    })
    const { router } = renderRoute('/market/orders/5')

    await user.click(await screen.findByRole('link', { name: 'Choose a transport company' }))
    expect(await screen.findByText(/Choosing transport for order #5/)).toBeInTheDocument()
    const card = await screen.findByRole('link', { name: /Musanze Movers/ })
    expect(card).toHaveTextContent('12 deliveries completed')
    expect(calls.some((c) => c.path === '/transport/providers/?district=24&page_size=50')).toBe(
      true,
    )
    await user.click(card)

    const box = await screen.findByRole('region', { name: 'Request transport' })
    expect(await within(box).findByLabelText('What needs to be moved')).toHaveValue(
      'Irish potatoes, 40 kg',
    )
    const [, dropoff] = within(box).getAllByRole('group')
    await user.selectOptions(within(dropoff).getByLabelText('Province'), '4')
    await user.selectOptions(within(dropoff).getByLabelText('District'), '25')
    await user.type(within(box).getByLabelText('Preferred date'), '2099-01-15')
    await user.click(within(box).getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/transport/requests/8'))
    expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({
      pickup_district: 24,
      dropoff_district: 25,
      load_weight_kg: '40',
      order: 5,
    })
  })

  it('stops offering companies once transport is booked', async () => {
    mockApi({
      ...signedIn(),
      'GET /marketplace/orders/5/': [200, order],
      'GET /transport/requests/': [200, paginated([detail({ status: 'scheduled' })])],
    })
    renderRoute('/market/orders/5')

    const section = await screen.findByRole('region', { name: 'Transport for this order' })
    expect(await within(section).findByText('Scheduled')).toBeInTheDocument()
    expect(within(section).queryByRole('link', { name: /another company/ })).toBeNull()
  })
})
