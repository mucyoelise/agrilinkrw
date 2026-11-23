import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { makeUser } from '@/test/fixtures'
import { mockApi, paginated, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

import type { InquiryDetail, MyListing, MyProfile, PublicListing } from './api'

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
    mockApi({ ...anonymous, 'GET /marketplace/listings/50/': [200, listing()] })
    renderRoute('/market/listings/50')

    expect(
      await screen.findByRole('heading', { name: 'Irish potatoes (Kinigi)' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Sign in or create an account to contact the seller/),
    ).toBeInTheDocument()
    const card = screen.getByText(/Sign in or create an account/).closest('section')!
    expect(within(card).getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/login?next=%2Fmarket%2Flistings%2F50',
    )
    expect(screen.getByText(/does not handle payments or delivery/)).toBeInTheDocument()
  })

  it('shows a not-available message for closed listings', async () => {
    mockApi({ ...anonymous, 'GET /marketplace/listings/51/': [404, { detail: 'Not found.' }] })
    renderRoute('/market/listings/51')
    expect(await screen.findByRole('alert')).toHaveTextContent(/not available/)
  })
})

describe('inquiries', () => {
  it('sends an inquiry and opens the conversation', async () => {
    const user = userEvent.setup()
    const detail: InquiryDetail = {
      id: 9,
      listing: {
        id: 50,
        title: 'Irish potatoes (Kinigi)',
        unit: 'kg',
        price_rwf: '450.00',
        status: 'published',
      },
      role: 'buyer',
      counterpart: "Jean's Fresh Farm",
      status: 'open',
      quantity_wanted: '500.000',
      unread: false,
      last_message_at: '2026-11-21T08:00:00Z',
      created_at: '2026-11-21T08:00:00Z',
      closed_at: null,
      available_quantity: '2000.000',
      offers: [],
      messages: [
        {
          id: 1,
          from_me: true,
          sender: 'Aline U.',
          body: 'Can you deliver 500 kg?',
          created_at: '2026-11-21T08:00:00Z',
        },
      ],
    }
    const { calls } = mockApi({
      ...signedIn(),
      'GET /marketplace/listings/50/': [200, listing()],
      'GET /marketplace/me/profile/': [404, { detail: 'Not found.' }],
      'POST /marketplace/listings/50/inquiries/': [201, detail],
      'GET /marketplace/inquiries/9/': [200, detail],
    })
    const { router } = renderRoute('/market/listings/50')

    const form = await screen.findByRole('region', { name: 'Ask the seller' })
    await user.type(within(form).getByLabelText('Your message'), 'Can you deliver 500 kg?')
    await user.type(within(form).getByLabelText(/^Quantity you want/), '500')
    await user.click(within(form).getByRole('button', { name: 'Send inquiry' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/market/inquiries/9'))
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
      message: 'Can you deliver 500 kg?',
      quantity_wanted: '500',
    })
    expect(await screen.findByText(/An accepted offer becomes an order/)).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Messages' })).toHaveTextContent(
      'Can you deliver 500 kg?',
    )
  })

  it('points to an existing open inquiry instead of creating a second one', async () => {
    const user = userEvent.setup()
    mockApi({
      ...signedIn(),
      'GET /marketplace/listings/50/': [200, listing()],
      'GET /marketplace/me/profile/': [404, {}],
      'POST /marketplace/listings/50/inquiries/': [
        400,
        { detail: ['You already have an open inquiry about this listing.'], inquiry: ['9'] },
      ],
    })
    renderRoute('/market/listings/50')

    const form = await screen.findByRole('region', { name: 'Ask the seller' })
    await user.type(within(form).getByLabelText('Your message'), 'Hello again')
    await user.click(within(form).getByRole('button', { name: 'Send inquiry' }))
    expect(await screen.findByRole('link', { name: 'Open it' })).toHaveAttribute(
      'href',
      '/market/inquiries/9',
    )
  })

  it('tells sellers they cannot inquire about their own listing', async () => {
    mockApi({
      ...signedIn(),
      'GET /marketplace/listings/50/': [200, listing()],
      'GET /marketplace/me/profile/': [200, profile],
    })
    renderRoute('/market/listings/50')
    expect(await screen.findByText(/This is your listing/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send inquiry' })).not.toBeInTheDocument()
  })

  it('shows the seller inbox with unread conversations and the nav badge', async () => {
    mockApi({
      ...signedIn(),
      'GET /marketplace/inquiries/?role=selling&page_size=100': [
        200,
        paginated([
          {
            id: 9,
            listing: {
              id: 50,
              title: 'Irish potatoes (Kinigi)',
              unit: 'kg',
              price_rwf: '450.00',
              status: 'published',
            },
            role: 'seller',
            counterpart: 'Aline U.',
            status: 'open',
            quantity_wanted: null,
            unread: true,
            last_message_at: '2026-11-21T08:00:00Z',
            created_at: '2026-11-21T08:00:00Z',
            closed_at: null,
          },
        ]),
      ],
    })
    renderRoute('/market/inquiries?role=selling')

    const row = await screen.findByRole('link', { name: /Irish potatoes/ })
    expect(within(row).getByText(/Aline U\./)).toBeInTheDocument()
    expect(within(row).getByText('Needs your reply')).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Main' })
    // The unread count loads separately; wait for it.
    expect(await within(nav).findByRole('link', { name: /Inquiries 1 unread/ })).toBeInTheDocument()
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
