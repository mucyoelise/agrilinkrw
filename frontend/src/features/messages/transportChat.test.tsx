import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { PublicProvider, TransportRequestDetail } from '@/features/transport/api'
import type { TransportChatDetail, TransportChatListItem } from '@/features/transport/chats'
import { makeUser, plainMessage } from '@/test/fixtures'
import { mockApi, paginated, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

const company = {
  id: 3,
  business_name: 'Musanze Movers',
  accepting_requests: true,
  suspended: false,
}

const publicCompany: PublicProvider = {
  id: 3,
  business_name: 'Musanze Movers',
  description: '',
  base_district: { id: 24, name: 'Musanze' },
  service_districts: [{ id: 24, name: 'Musanze' }],
  vehicle_types: ['small_truck'],
  max_load_kg: 3000,
  accepting_requests: true,
  reviewed: true,
  completed_jobs: 2,
}

function row(overrides: Partial<TransportChatListItem> = {}): TransportChatListItem {
  return {
    id: 5,
    role: 'requester',
    counterpart: 'Musanze Movers',
    provider: company,
    unread: true,
    last_message_at: '2026-12-24T09:00:00Z',
    created_at: '2026-12-24T08:00:00Z',
    preview: { kind: 'request', from_me: false, text: '' },
    ...overrides,
  }
}

function request(overrides: Partial<TransportRequestDetail> = {}): TransportRequestDetail {
  return {
    id: 8,
    role: 'requester',
    counterpart: 'Musanze Movers',
    pickup_district: { id: 24, name: 'Musanze' },
    dropoff_district: { id: 25, name: 'Burera' },
    preferred_date: '2026-12-28',
    load_description: '20 bags of potatoes',
    status: 'quoted',
    quote_rwf: '25000.00',
    needs_action: true,
    created_at: '2026-12-24T07:00:00Z',
    updated_at: '2026-12-24T09:00:00Z',
    provider: { id: 3, business_name: 'Musanze Movers' },
    pickup_details: '',
    dropoff_details: '',
    load_weight_kg: null,
    order: null,
    quote_note: 'Leaves at 7:00',
    quoted_at: '2026-12-24T09:00:00Z',
    scheduled_at: null,
    picked_up_at: null,
    delivered_at: null,
    closed_at: null,
    close_reason: '',
    events: [
      {
        id: 2,
        event: 'quoted',
        by: 'provider',
        from_status: 'requested',
        to_status: 'quoted',
        note: '',
        created_at: '2026-12-24T09:00:00Z',
      },
    ],
    actions: ['accept', 'cancel'],
    finance: null,
    chat: 5,
    ...overrides,
  }
}

function chat(overrides: Partial<TransportChatDetail> = {}): TransportChatDetail {
  const { preview: _, ...base } = row({ unread: false })
  return {
    ...base,
    messages: [
      {
        id: 1,
        from_me: true,
        sender: 'Aline U.',
        body: 'How much would you charge?',
        ...plainMessage,
        created_at: '2026-12-24T08:00:00Z',
      },
    ],
    requests: [],
    ...overrides,
  }
}

const customer = (): Routes => ({
  'GET /auth/me/': [200, makeUser({ id: 2 })],
  'GET /farms/': [200, paginated([])],
  'GET /marketplace/notifications/': [200, { buying: 0, selling: 0, total: 0 }],
  'GET /marketplace/inquiries/?page_size=100': [200, paginated([])],
  'GET /transport/notifications/': [
    200,
    { provider: 0, requester: 1, total: 1, messages: { requester: 1, provider: 0 } },
  ],
  'GET /transport/me/provider/': [404, {}],
  'GET /transport/chats/?role=requester&page_size=100': [200, paginated([row()])],
})

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
})
afterEach(() => vi.restoreAllMocks())

describe('customers', () => {
  it('contact a company and land in the chat', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...customer(),
      'GET /transport/providers/3/': [200, publicCompany],
      'GET /transport/chats/?role=requester&provider=3&page_size=100': [200, paginated([])],
      'POST /transport/providers/3/messages/': [201, chat()],
      'GET /transport/chats/5/': [200, chat()],
    })
    const { router } = renderRoute('/transport/providers/3')
    await user.click(await screen.findByRole('link', { name: 'Contact company' }))
    await user.click(await screen.findByRole('button', { name: 'How much would you charge?' }))
    await user.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/messages/transport/5'))
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
      message: 'How much would you charge?',
    })
    expect(await screen.findByRole('log')).toHaveTextContent('How much would you charge?')
  })

  it('accept a quote inside the chat, below the earlier message', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { calls } = mockApi({
      ...customer(),
      'GET /transport/chats/5/': [200, chat({ requests: [request()] })],
      'POST /transport/requests/8/accept/': [200, request({ status: 'scheduled' })],
    })
    renderRoute('/messages/transport/5')
    const items = within(await screen.findByRole('log')).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('How much would you charge?')
    expect(items[1]).toHaveTextContent('Musanze → Burera')
    expect(items[1]).toHaveTextContent(/RWF\s?25,000/)
    await user.click(within(items[1]!).getByRole('button', { name: 'Accept quote' }))
    await waitFor(() =>
      expect(calls.some((c) => c.path === '/transport/requests/8/accept/')).toBe(true),
    )
  })

  it('see company chats in the same inbox, counted in the menu', async () => {
    mockApi(customer())
    renderRoute('/messages?show=transport')
    const list = await screen.findByRole('region', { name: 'Your chats' })
    const link = await within(list).findByRole('link', { name: /Musanze Movers/ })
    expect(link).toHaveTextContent('Transport request')
    expect(link).toHaveAttribute('href', '/messages/transport/5?show=transport')
    const menu = screen.getByRole('navigation', { name: 'Main' })
    expect(await within(menu).findByRole('link', { name: /Messages 1 unread/ })).toBeVisible()
  })

  it('cannot write to a suspended company', async () => {
    mockApi({
      ...customer(),
      'GET /transport/chats/5/': [200, chat({ provider: { ...company, suspended: true } })],
    })
    renderRoute('/messages/transport/5')
    expect(await screen.findByText(/This transport company is suspended/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Write a message')).not.toBeInTheDocument()
  })
})

describe('transport companies', () => {
  const theirs = {
    ...row({ role: 'provider', counterpart: 'Aline U.' }),
    preview: { kind: 'message' as const, from_me: false, text: 'How much would you charge?' },
  }

  it('have their own inbox with customers only', async () => {
    const { calls } = mockApi({
      ...customer(),
      'GET /auth/me/': [
        200,
        makeUser({ id: 2, roles: ['farmer', 'transporter'], portals: ['user', 'transport'] }),
      ],
      'GET /transport/notifications/': [
        200,
        { provider: 0, requester: 0, total: 0, messages: { requester: 0, provider: 1 } },
      ],
      'GET /transport/chats/?role=provider&page_size=100': [200, paginated([theirs])],
      'GET /transport/chats/5/': [
        200,
        chat({
          role: 'provider',
          counterpart: 'Aline U.',
          requests: [request({ role: 'provider', status: 'requested', actions: ['quote'] })],
        }),
      ],
    })
    const user = userEvent.setup()
    renderRoute('/messages?role=provider')
    const menu = await screen.findByRole('navigation', { name: 'Main' })
    expect(await within(menu).findByRole('link', { name: /Messages 1 unread/ })).toBeVisible()
    await user.click(await screen.findByRole('link', { name: /Aline U\./ }))

    expect(await screen.findByRole('region', { name: 'Chat with Aline U.' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: /quote/i })).toBeInTheDocument()
    expect(screen.getByLabelText('Switch portal')).toHaveValue('transport')
    expect(calls.some((c) => c.path.startsWith('/marketplace/inquiries/'))).toBe(false)
  })

  it('without the user portal keep their product chats too', async () => {
    mockApi({
      ...customer(),
      'GET /auth/me/': [200, makeUser({ id: 2, roles: ['transporter'], portals: ['transport'] })],
      'GET /marketplace/notifications/': [200, { buying: 1, selling: 0, total: 1 }],
      'GET /transport/chats/?page_size=100': [200, paginated([theirs])],
    })
    renderRoute('/messages')
    expect(await screen.findByRole('link', { name: /Aline U\./ })).toBeInTheDocument()
    const menu = screen.getByRole('navigation', { name: 'Main' })
    expect(await within(menu).findByRole('link', { name: /Messages 2 unread/ })).toBeVisible()
  })
})
