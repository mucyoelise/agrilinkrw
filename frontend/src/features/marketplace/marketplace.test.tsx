import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { makeUser } from '@/test/fixtures'
import { mockApi, paginated, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

import type { MyListing, MyProfile, PublicListing } from './api'

const place = {
  district: { id: 24, name: 'Musanze' },
  province: { id: 4, name: 'Northern Province' },
}

function listing(overrides: Partial<PublicListing> = {}): PublicListing {
  return {
    id: 50,
    title: 'Irish potatoes (Kinigi)',
    description: 'Fresh, sorted.',
    category: 'crop_produce',
    quantity: '2000.000',
    unit: 'kg',
    price_rwf: '450.00',
    location: place,
    photos: [],
    published_at: '2026-11-20T08:00:00Z',
    seller: { id: 7, shop_name: "Jean's Fresh Farm", reviewed: true },
    ...overrides,
  }
}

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

const anonymous: Routes = {
  'GET /auth/me/': [403, { detail: 'Authentication credentials were not provided.' }],
  'GET /locations/?level=province': [
    200,
    [{ id: 4, name: 'Northern Province', level: 'province', parent: null, has_children: true }],
  ],
}

const signedIn = (verified = true): Routes => ({
  'GET /auth/me/': [200, makeUser({ id: 2, email_verified: verified })],
  'GET /farms/?page_size=100': [200, paginated([])],
  'GET /marketplace/notifications/': [200, { buying: 0, selling: 1, total: 1 }],
  'GET /locations/?level=province': anonymous['GET /locations/?level=province'],
})

describe('public catalog', () => {
  it('lets visitors search without an account', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...anonymous,
      'GET /marketplace/listings/?page=1': [200, paginated([listing()])],
      'GET /marketplace/listings/?q=potatoes&page=1': [200, paginated([listing()])],
    })
    renderRoute('/market')

    const card = await screen.findByRole('link', { name: /Irish potatoes \(Kinigi\)/ })
    expect(card).toHaveAttribute('href', '/market/listings/50')
    expect(within(card).getByText('Reviewed by AgriLink')).toBeInTheDocument()
    expect(
      within(card).getByText(/2,000 kg available · Musanze, Northern Province/),
    ).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Sell on AgriLink' })).not.toBeInTheDocument()
    // Heading outline (audit 2026-11-23): page h1 → result count h2 → listing titles h3.
    expect(screen.getByRole('heading', { level: 2, name: '1 listing' })).toBeInTheDocument()
    expect(
      within(card).getByRole('heading', { level: 3, name: 'Irish potatoes (Kinigi)' }),
    ).toBeInTheDocument()

    await user.type(screen.getByRole('searchbox', { name: 'Search the marketplace' }), 'potatoes')
    await user.click(screen.getByRole('button', { name: 'Search' }))
    await waitFor(() =>
      expect(calls.some((c) => c.path === '/marketplace/listings/?q=potatoes&page=1')).toBe(true),
    )
  })

  it('asks visitors to sign in before contacting a seller', async () => {
    const user = userEvent.setup()
    mockApi({ ...anonymous, 'GET /marketplace/listings/50/': [200, listing()] })
    const { router } = renderRoute('/market/listings/50')

    expect(
      await screen.findByRole('heading', { name: 'Irish potatoes (Kinigi)' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/does not handle payments or delivery/)).toBeInTheDocument()
    expect(screen.getByText(/asked to sign in or create an account/)).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Contact seller' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(router.state.location.search).toBe('?next=%2Fmessages%2Fnew%2F50')
  })

  it('shows a not-available message for closed listings', async () => {
    mockApi({ ...anonymous, 'GET /marketplace/listings/51/': [404, { detail: 'Not found.' }] })
    renderRoute('/market/listings/51')
    expect(await screen.findByRole('alert')).toHaveTextContent(/not available/)
  })
})

describe('contacting the seller', () => {
  it('opens a chat about the product', async () => {
    mockApi({
      ...signedIn(),
      'GET /marketplace/listings/50/': [200, listing()],
      'GET /marketplace/me/profile/': [404, {}],
    })
    renderRoute('/market/listings/50')
    expect(await screen.findByRole('link', { name: 'Contact seller' })).toHaveAttribute(
      'href',
      '/messages/new/50',
    )
  })

  it('tells sellers they cannot message themselves', async () => {
    mockApi({
      ...signedIn(),
      'GET /marketplace/listings/50/': [200, listing()],
      'GET /marketplace/me/profile/': [200, profile],
    })
    renderRoute('/market/listings/50')
    expect(await screen.findByText(/This is your listing/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Contact seller' })).not.toBeInTheDocument()
  })
})

describe('selling', () => {
  it('asks for a confirmed email first', async () => {
    mockApi({ ...signedIn(false), 'GET /marketplace/me/profile/': [404, {}] })
    renderRoute('/market/selling')
    expect(await screen.findByText(/Confirm your email address before selling/)).toBeInTheDocument()
  })

  it('creates a shop', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...signedIn(),
      'GET /marketplace/me/profile/': [404, {}],
      'GET /locations/?parent=4': [
        200,
        [{ id: 24, name: 'Musanze', level: 'district', parent: 4, has_children: false }],
      ],
      'POST /marketplace/me/profile/': [201, profile],
    })
    renderRoute('/market/selling')

    await user.type(await screen.findByLabelText('Shop name'), "Jean's Fresh Farm")
    await user.selectOptions(screen.getByLabelText('Province'), '4')
    await waitFor(() =>
      expect(within(screen.getByLabelText('District')).getAllByRole('option')).toHaveLength(2),
    )
    await user.selectOptions(screen.getByLabelText('District'), '24')
    expect(screen.getByText(/name, email and phone are never shown/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Create your shop' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true))
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
      shop_name: "Jean's Fresh Farm",
      seller_type: 'producer',
      description: '',
      district: 24,
    })
  })

  it('publishes a listing linked privately to a farm record, limited to the shop type', async () => {
    const user = userEvent.setup()
    const saved: MyListing = {
      ...listing(),
      district: 24,
      status: 'published',
      source: { kind: 'planting_cycle', id: 4, farm_id: 10, label: 'Irish potato · Valley' },
      inquiry_count: 0,
      created_at: '2026-11-21T08:00:00Z',
      updated_at: '2026-11-21T08:00:00Z',
    }
    const { calls } = mockApi({
      ...signedIn(),
      'GET /marketplace/me/profile/': [200, profile],
      'GET /locations/?parent=4': [
        200,
        [{ id: 24, name: 'Musanze', level: 'district', parent: 4, has_children: false }],
      ],
      'GET /marketplace/me/listing-sources/': [
        200,
        {
          planting_cycles: [
            { id: 4, label: 'Irish potato · Valley', farm: 'Ubumwe Farm', crop: 'Irish potato' },
          ],
          batches: [],
          animals: [],
        },
      ],
      'POST /marketplace/me/listings/': [201, saved],
      'GET /marketplace/me/listings/50/': [200, saved],
    })
    const { router } = renderRoute('/market/selling/listings/new')

    const category = await screen.findByLabelText('Category')
    expect(within(category).queryByRole('option', { name: 'Fertilizer' })).not.toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByLabelText(/^From your farm records/)).toBeInTheDocument(),
    )
    expect(screen.getByText(/Buyers never see your farm or records/)).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText(/^From your farm records/), 'planting_cycle:4')
    await user.type(screen.getByLabelText('Title'), 'Irish potatoes (Kinigi)')
    await user.selectOptions(category, 'crop_produce')
    await user.type(screen.getByLabelText('Quantity available'), '2000')
    await user.type(screen.getByLabelText('Price per kg (RWF)'), '450')
    await waitFor(() => expect(screen.getByLabelText('District')).toHaveValue('24'))
    await user.click(screen.getByRole('button', { name: 'Publish' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/market/selling/listings/50'))
    expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({
      title: 'Irish potatoes (Kinigi)',
      category: 'crop_produce',
      quantity: '2000',
      unit: 'kg',
      price_rwf: '450',
      district: 24,
      status: 'published',
      source_cycle: 4,
      source_batch: null,
      source_animal: null,
    })
    expect(await screen.findByRole('heading', { name: 'Photos' })).toBeInTheDocument()
  })
})
