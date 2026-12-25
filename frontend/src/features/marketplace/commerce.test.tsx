import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { makeFarm, makeUser } from '@/test/fixtures'
import { mockApi, paginated, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

import type { InquiryDetail, MyListing, MyProfile, Offer, OrderDetail } from './api'

const place = {
  district: { id: 24, name: 'Musanze' },
  province: { id: 4, name: 'Northern Province' },
}

const signedIn = (): Routes => ({
  'GET /transport/requests/': [200, paginated([])],
  'GET /auth/me/': [200, makeUser({ id: 2 })],
  'GET /farms/?page_size=100': [
    200,
    paginated([
      makeFarm({ id: 10, name: 'Ubumwe Farm', my_role: 'owner' }),
      makeFarm({ id: 11, name: 'Neighbour Farm', my_role: 'worker' }),
    ]),
  ],
  'GET /marketplace/inquiries/?page_size=100': [200, paginated([])],
  'GET /marketplace/notifications/': [
    200,
    { buying: 0, selling: 0, total: 0, orders: { buying: 1, selling: 0, total: 1 } },
  ],
})

function offer(overrides: Partial<Offer> = {}): Offer {
  return {
    id: 31,
    from_me: false,
    proposed_by: 'seller',
    quantity: '40.000',
    unit_price_rwf: '430.00',
    total_rwf: '17200.00',
    note: 'Pickup at Kinigi market',
    status: 'pending',
    can_respond: true,
    order: null,
    created_at: '2026-11-22T08:00:00Z',
    responded_at: null,
    ...overrides,
  }
}

function inquiry(offers: Offer[] = []): InquiryDetail {
  return {
    id: 9,
    listing: {
      id: 50,
      title: 'Irish potatoes',
      photo: null,
      unit: 'kg',
      price_rwf: '450.00',
      status: 'published',
    },
    role: 'buyer',
    counterpart: "Jean's Fresh Farm",
    status: 'answered',
    quantity_wanted: '40.000',
    unread: false,
    last_message_at: '2026-11-22T08:00:00Z',
    created_at: '2026-11-21T08:00:00Z',
    closed_at: null,
    available_quantity: '100.000',
    messages: [],
    offers,
  }
}

function order(overrides: Partial<OrderDetail> = {}): OrderDetail {
  return {
    id: 5,
    role: 'buyer',
    counterpart: "Jean's Fresh Farm",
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
    terms: 'Pickup at Kinigi market',
    fulfilled_at: null,
    completed_at: null,
    cancelled_at: null,
    cancel_reason: '',
    paid_offline_at: null,
    events: [
      {
        id: 1,
        event: 'created',
        by: 'me',
        from_status: '',
        to_status: 'confirmed',
        note: '',
        created_at: '2026-11-22T09:00:00Z',
      },
    ],
    actions: ['cancel'],
    finance: null,
    listing_district: { id: 24, name: 'Musanze', province: 4 },
    ...overrides,
  }
}

afterEach(() => vi.restoreAllMocks())

describe('offers in a chat', () => {
  it('accepts the seller offer and opens the new order', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { calls } = mockApi({
      ...signedIn(),
      'GET /marketplace/inquiries/9/': [200, inquiry([offer()])],
      'POST /marketplace/offers/31/accept/': [201, order()],
      'GET /marketplace/orders/5/': [200, order()],
    })
    const { router } = renderRoute('/messages/9')

    const offers = await screen.findByRole('log', { name: 'Conversation' })
    expect(offers).toHaveTextContent("Seller's offer")
    expect(offers).toHaveTextContent(/40 kg at RWF\s?430 each · total RWF\s?17,200/)
    expect(offers).toHaveTextContent('Pickup at Kinigi market')
    await user.click(within(offers).getByRole('button', { name: 'Accept and create order' }))

    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/17,200/))
    await waitFor(() => expect(router.state.location.pathname).toBe('/market/orders/5'))
    expect(calls.some((c) => c.method === 'POST' && c.path === '/marketplace/offers/31/accept/'))
    expect(await screen.findByRole('heading', { name: /Order #5/ })).toBeInTheDocument()
  })

  it('checks the quantity before sending a counter-offer', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...signedIn(),
      'GET /marketplace/inquiries/9/': [200, inquiry([offer()])],
      'POST /marketplace/inquiries/9/offers/': [201, inquiry([offer({ status: 'countered' })])],
    })
    renderRoute('/messages/9')

    await user.click(await screen.findByRole('button', { name: 'Make a counter-offer' }))
    expect(screen.getByText('Available now: 100 kg')).toBeInTheDocument()
    expect(screen.getByText('Sending a new offer replaces the open one.')).toBeInTheDocument()
    const quantity = screen.getByLabelText('Quantity (kg)')
    expect(quantity).toHaveValue('40')
    await user.clear(quantity)
    await user.type(quantity, '150')
    await user.click(screen.getByRole('button', { name: 'Send offer' }))
    expect(await screen.findByText('Only 100 kg available.')).toBeInTheDocument()
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0)

    await user.clear(quantity)
    await user.type(quantity, '40')
    const price = screen.getByLabelText('Price per kg (RWF)')
    await user.clear(price)
    await user.type(price, '410')
    expect(screen.getByText(/Total: RWF\s?16,400/)).toBeInTheDocument()
    await user.type(screen.getByLabelText(/^Terms/), 'I collect on Friday')
    await user.click(screen.getByRole('button', { name: 'Send offer' }))
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
        quantity: '40',
        unit_price_rwf: '410',
        note: 'I collect on Friday',
      }),
    )
  })

  it('lets the proposer withdraw but not accept their own offer', async () => {
    mockApi({
      ...signedIn(),
      'GET /marketplace/inquiries/9/': [
        200,
        inquiry([offer({ from_me: true, proposed_by: 'buyer', can_respond: false })]),
      ],
    })
    renderRoute('/messages/9')
    const offers = await screen.findByRole('log', { name: 'Conversation' })
    expect(within(offers).getByRole('button', { name: 'Withdraw' })).toBeInTheDocument()
    expect(
      within(offers).queryByRole('button', { name: 'Accept and create order' }),
    ).not.toBeInTheDocument()
  })
})

describe('orders', () => {
  it('lists orders and flags the ones waiting for me', async () => {
    mockApi({
      ...signedIn(),
      'GET /marketplace/orders/?role=buying&page_size=100': [
        200,
        paginated([{ ...order({ status: 'fulfilled', needs_action: true }) }]),
      ],
    })
    renderRoute('/market/orders')
    const link = await screen.findByRole('link', { name: /Order #5 · Irish potatoes/ })
    expect(link).toHaveAttribute('href', '/market/orders/5')
    expect(link).toHaveTextContent('(needs your action)')
    expect(within(link).getByText('Handed over')).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: /Orders 1 needs your action/ })).toBeVisible()
  })

  it('seller hands over an order after confirming', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const sellerOrder = order({
      role: 'seller',
      counterpart: 'Aline U.',
      needs_action: true,
      actions: ['fulfil', 'cancel', 'mark_paid'],
    })
    const { calls } = mockApi({
      ...signedIn(),
      'GET /marketplace/orders/5/': [200, sellerOrder],
      'POST /marketplace/orders/5/fulfil/': [200, { ...sellerOrder, status: 'fulfilled' }],
    })
    renderRoute('/market/orders/5')

    expect(await screen.findByText('For Aline U.', { exact: false })).toBeInTheDocument()
    expect(screen.getByText(/Hand the goods over/)).toBeInTheDocument()
    expect(screen.getByText(/once it is completed/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Mark as handed over' }))
    await waitFor(() =>
      expect(calls.some((c) => c.path === '/marketplace/orders/5/fulfil/')).toBe(true),
    )
  })

  it('needs a reason to cancel', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...signedIn(),
      'GET /marketplace/orders/5/': [200, order()],
      'POST /marketplace/orders/5/cancel/': [
        200,
        order({ status: 'cancelled', cancel_reason: 'Found closer', actions: [] }),
      ],
    })
    renderRoute('/market/orders/5')

    await user.click(await screen.findByRole('button', { name: 'Cancel order' }))
    await user.click(screen.getByRole('button', { name: 'Cancel the order' }))
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0)
    await user.type(screen.getByLabelText('Reason for cancelling'), 'Found closer')
    await user.click(screen.getByRole('button', { name: 'Cancel the order' }))
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ reason: 'Found closer' }),
    )
  })

  it('records a completed purchase in a farm the buyer owns or manages', async () => {
    const user = userEvent.setup()
    const completed = order({ status: 'completed', actions: ['finance'] })
    const { calls } = mockApi({
      ...signedIn(),
      'GET /marketplace/orders/5/': [200, completed],
      'POST /marketplace/orders/5/finance/': [
        200,
        {
          ...completed,
          finance: {
            farm_id: 10,
            farm_name: 'Ubumwe Farm',
            transaction_id: 77,
            kind: 'expense',
            category: 'other_expense',
            amount_rwf: '17200.00',
            date: '2026-11-23',
          },
        },
      ],
    })
    renderRoute('/market/orders/5')

    const section = await screen.findByRole('region', { name: 'Farm finance' })
    expect(within(section).getByText(/as an expense/)).toBeInTheDocument()
    const select = await within(section).findByLabelText('Farm')
    // Only farms where the user is owner or manager are offered.
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Ubumwe Farm'])
    await user.click(within(section).getByRole('button', { name: 'Record in finance' }))
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ farm: 10 }))
  })
})

describe('listing stock', () => {
  const profile: MyProfile = {
    id: 7,
    shop_name: "Jean's Fresh Farm",
    seller_type: 'producer',
    description: '',
    district: 24,
    location: place,
    review_status: 'not_reviewed',
    suspended: false,
    created_at: '2026-11-01T08:00:00Z',
  }
  const mine: MyListing = {
    id: 50,
    title: 'Irish potatoes',
    description: '',
    category: 'crop_produce',
    quantity: '60.000',
    unit: 'kg',
    price_rwf: '450.00',
    location: place,
    photos: [],
    district: 24,
    status: 'published',
    published_at: '2026-11-20T08:00:00Z',
    source: null,
    inquiry_count: 1,
    created_at: '2026-11-20T08:00:00Z',
    updated_at: '2026-11-22T08:00:00Z',
  }

  it('shows the ledger and does not resend an unchanged quantity', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...signedIn(),
      'GET /marketplace/me/profile/': [200, profile],
      'GET /marketplace/me/listings/50/': [200, mine],
      'PATCH /marketplace/me/listings/50/': [200, mine],
      'GET /locations/?level=province': [
        200,
        [{ id: 4, name: 'Northern Province', level: 'province', parent: null, has_children: true }],
      ],
      'GET /locations/?parent=4': [
        200,
        [{ id: 24, name: 'Musanze', level: 'district', parent: 4, has_children: false }],
      ],
      'GET /marketplace/me/listing-sources/': [
        200,
        { planting_cycles: [], batches: [], animals: [] },
      ],
      'GET /marketplace/me/listings/50/stock/?page_size=50': [
        200,
        paginated([
          {
            id: 2,
            kind: 'order_reserved',
            quantity_change: '-40.000',
            balance_after: '60.000',
            order: 5,
            note: 'Order #5',
            created_at: '2026-11-22T09:00:00Z',
          },
          {
            id: 1,
            kind: 'initial',
            quantity_change: '100.000',
            balance_after: '100.000',
            order: null,
            note: '',
            created_at: '2026-11-20T08:00:00Z',
          },
        ]),
      ],
    })
    renderRoute('/market/selling/listings/50')

    const stock = await screen.findByRole('region', { name: 'Stock' })
    expect(within(stock).getByText('Available: 60 kg')).toBeInTheDocument()
    expect(await within(stock).findByRole('link', { name: 'order #5' })).toHaveAttribute(
      'href',
      '/market/orders/5',
    )
    expect(stock).toHaveTextContent('−40 kg')

    // The listing's buttons are at the end of the page, after the stock and the photos.
    const saveButton = screen.getByRole('button', { name: 'Save changes' })
    const photos = screen.getByRole('heading', { name: 'Photos' })
    for (const button of [saveButton, screen.getByRole('button', { name: 'Close listing' })]) {
      for (const card of [stock, photos]) {
        expect(card.compareDocumentPosition(button)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
      }
    }

    const title = screen.getByLabelText('Title')
    await user.clear(title)
    // A failed save from down there still leads back to the wrong field.
    await user.click(saveButton)
    expect(title).toHaveFocus()
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false)
    await user.type(title, 'Irish potatoes, sorted')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true))
    const patch = calls.find((c) => c.method === 'PATCH')!.body as Record<string, unknown>
    expect(patch.title).toBe('Irish potatoes, sorted')
    expect(patch).not.toHaveProperty('quantity')
  })
})
