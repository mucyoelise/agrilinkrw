import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { InquiryDetail, InquiryListItem, PublicListing } from '@/features/marketplace/api'
import { makeUser, plainMessage } from '@/test/fixtures'
import { mockApi, paginated, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

const LIST = 'GET /marketplace/inquiries/?page_size=100'
const ABOUT_50 = 'GET /marketplace/inquiries/?role=buying&listing=50'
const photo = { id: 3, url: '/media/potatoes.jpg', width: 800, height: 600 }

const product = {
  id: 50,
  title: 'Irish potatoes',
  photo,
  unit: 'kg' as const,
  price_rwf: '450.00',
  status: 'published' as const,
}

function row(overrides: Partial<InquiryListItem> = {}): InquiryListItem {
  return {
    id: 9,
    listing: product,
    role: 'buyer',
    counterpart: "Jean's Fresh Farm",
    status: 'open',
    quantity_wanted: '500.000',
    unread: false,
    last_message_at: '2026-12-24T08:00:00Z',
    created_at: '2026-12-24T08:00:00Z',
    closed_at: null,
    preview: { kind: 'message', from_me: true, text: 'Can you deliver it?' },
    ...overrides,
  }
}

function chat(overrides: Partial<InquiryDetail> = {}): InquiryDetail {
  return {
    ...row(),
    available_quantity: '2000.000',
    offers: [],
    messages: [
      {
        id: 1,
        from_me: true,
        sender: 'Aline U.',
        body: 'Can you deliver it?',
        ...plainMessage,
        created_at: '2026-12-24T08:00:00Z',
      },
    ],
    ...overrides,
  }
}

const listing: PublicListing = {
  id: 50,
  title: 'Irish potatoes',
  description: '',
  category: 'crop_produce',
  quantity: '2000.000',
  unit: 'kg',
  price_rwf: '450.00',
  location: { district: { id: 24, name: 'Musanze' }, province: { id: 4, name: 'Northern' } },
  photos: [photo],
  published_at: '2026-12-20T08:00:00Z',
  seller: { id: 7, shop_name: "Jean's Fresh Farm", reviewed: false },
}

const signedIn = (rows: InquiryListItem[] = []): Routes => ({
  'GET /auth/me/': [200, makeUser({ id: 2 })],
  'GET /farms/?page_size=100': [200, paginated([])],
  'GET /marketplace/notifications/': [200, { buying: 0, selling: 1, total: 1 }],
  'GET /marketplace/me/profile/': [404, {}],
  [LIST]: [200, paginated(rows)],
  'GET /transport/chats/?role=requester&page_size=100': [200, paginated([])],
})

afterEach(() => vi.restoreAllMocks())

describe('starting a chat', () => {
  it('shows the product, sends the first message and quotes the product in the chat', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...signedIn(),
      [ABOUT_50]: [200, paginated([])],
      'GET /marketplace/listings/50/': [200, listing],
      'POST /marketplace/listings/50/inquiries/': [201, chat()],
      'GET /marketplace/inquiries/9/': [200, chat()],
    })
    const { router } = renderRoute('/messages/new/50')

    const draft = await screen.findByRole('region', { name: "Chat with Jean's Fresh Farm" })
    expect(within(draft).getByRole('link', { name: /About this product/ })).toHaveTextContent(
      'Irish potatoes',
    )
    expect(within(draft).getByRole('button', { name: 'Send' })).toBeDisabled()
    await user.type(within(draft).getByLabelText(/^Quantity you want/), '500')
    await user.click(within(draft).getByRole('button', { name: 'Can you deliver it?' }))
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0)
    await user.click(within(draft).getByRole('button', { name: 'Send' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/messages/9'))
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
      message: 'Can you deliver it?',
      quantity_wanted: '500',
    })
    const log = await screen.findByRole('log', { name: 'Conversation' })
    const first = within(log).getAllByRole('listitem')[0]!
    expect(first).toHaveTextContent('Can you deliver it?')
    expect(within(first).getByRole('link', { name: /Irish potatoes/ })).toHaveAttribute(
      'href',
      '/market/listings/50',
    )
    expect(first).toHaveTextContent('Wants 500 kg')
  })

  it('reopens the running chat about the same product', async () => {
    mockApi({
      ...signedIn([row()]),
      [ABOUT_50]: [200, paginated([row({ id: 4, status: 'closed' }), row()])],
      'GET /marketplace/listings/50/': [200, listing],
      'GET /marketplace/inquiries/9/': [200, chat()],
    })
    const { router } = renderRoute('/messages/new/50')
    await waitFor(() => expect(router.state.location.pathname).toBe('/messages/9'))
  })
})

describe('an open chat', () => {
  it('sends with Enter, keeps Shift+Enter for a new line and shows the reply', async () => {
    const user = userEvent.setup()
    const sent = chat({
      messages: [
        ...chat().messages,
        {
          id: 2,
          from_me: true,
          sender: 'Aline U.',
          body: 'Hello\nthere',
          ...plainMessage,
          created_at: '2026-12-24T09:00:00Z',
        },
      ],
    })
    const { calls } = mockApi({
      ...signedIn([row()]),
      'GET /marketplace/inquiries/9/': [200, chat()],
      'POST /marketplace/inquiries/9/messages/': [201, sent],
    })
    renderRoute('/messages/9')

    const box = await screen.findByLabelText('Write a message')
    await user.type(box, 'Hello{Shift>}{Enter}{/Shift}there{Enter}')
    await waitFor(() => expect(box).toHaveValue(''))
    expect(calls.filter((c) => c.method === 'POST').map((c) => c.body)).toEqual([
      { message: 'Hello\nthere' },
    ])
    expect(within(screen.getByRole('log')).getAllByRole('listitem')).toHaveLength(2)
  })

  it('shows a reply that arrives while the chat is open, without reloading', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const routes: Routes = {
        ...signedIn([row()]),
        'GET /marketplace/inquiries/9/': [200, chat()],
      }
      mockApi(routes)
      renderRoute('/messages/9')
      const log = await screen.findByRole('log')
      expect(within(log).getAllByRole('listitem')).toHaveLength(1)

      const reply = {
        id: 2,
        from_me: false,
        sender: "Jean's Fresh Farm",
        body: 'Yes, tomorrow',
        ...plainMessage,
        created_at: '2026-12-24T09:00:00Z',
      }
      routes['GET /marketplace/inquiries/9/'] = [
        200,
        chat({ messages: [...chat().messages, reply], last_message_at: reply.created_at }),
      ]
      await vi.advanceTimersByTimeAsync(5_100)
      expect(await within(log).findByText('Yes, tomorrow')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps the text when sending fails', async () => {
    const user = userEvent.setup()
    mockApi({
      ...signedIn([row()]),
      'GET /marketplace/inquiries/9/': [200, chat()],
      'POST /marketplace/inquiries/9/messages/': [400, { detail: 'This inquiry is closed.' }],
    })
    renderRoute('/messages/9')
    const box = await screen.findByLabelText('Write a message')
    await user.type(box, 'Hello{Enter}')
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(box).toHaveValue('Hello')
  })

  it('places offers between the messages in time order', async () => {
    mockApi({
      ...signedIn([row()]),
      'GET /marketplace/inquiries/9/': [
        200,
        chat({
          messages: [
            ...chat().messages,
            {
              id: 2,
              from_me: false,
              sender: "Jean's Fresh Farm",
              body: 'Take it today',
              ...plainMessage,
              created_at: '2026-12-24T10:00:00Z',
            },
          ],
          offers: [
            {
              id: 31,
              from_me: false,
              proposed_by: 'seller',
              quantity: '40.000',
              unit_price_rwf: '430.00',
              total_rwf: '17200.00',
              note: '',
              status: 'pending',
              can_respond: true,
              order: null,
              created_at: '2026-12-24T09:00:00Z',
              responded_at: null,
            },
          ],
        }),
      ],
    })
    renderRoute('/messages/9')
    const items = within(await screen.findByRole('log')).getAllByRole('listitem')
    expect(items.map((li) => /Seller's offer|Take it|deliver/.exec(li.textContent)?.[0])).toEqual([
      'deliver',
      "Seller's offer",
      'Take it',
    ])
    expect(within(items[1]!).getByRole('button', { name: 'Counter-offer' })).toBeInTheDocument()
  })
})

describe('the inbox', () => {
  const rows = [
    row({
      id: 12,
      role: 'seller',
      counterpart: 'Eric N.',
      unread: true,
      preview: { kind: 'offer', from_me: false, text: '' },
    }),
    row(),
  ]

  it('lists both sides, filters them and shows the unread count in the menu', async () => {
    const user = userEvent.setup()
    mockApi(signedIn(rows))
    renderRoute('/messages')

    const list = await screen.findByRole('region', { name: 'Your chats' })
    const buyer = await within(list).findByRole('link', { name: /Eric N\./ })
    expect(buyer).toHaveTextContent('Price offer')
    expect(within(buyer).getByText('unread')).toBeInTheDocument()
    expect(within(list).getByText('You: Can you deliver it?')).toBeInTheDocument()
    const menu = screen.getByRole('navigation', { name: 'Main' })
    expect(await within(menu).findByRole('link', { name: /Messages 1 unread/ })).toBeVisible()

    await user.click(within(list).getByRole('button', { name: 'Buying' }))
    expect(within(list).queryByRole('link', { name: /Eric N\./ })).not.toBeInTheDocument()
    expect(within(list).getByRole('link', { name: /Jean's Fresh Farm/ })).toBeInTheDocument()
  })

  it('opens links from earlier emails', async () => {
    mockApi({ ...signedIn(rows), 'GET /marketplace/inquiries/9/': [200, chat()] })
    const old = renderRoute('/market/inquiries/9')
    await waitFor(() => expect(old.router.state.location.pathname).toBe('/messages/9'))
    old.unmount()
    const inbox = renderRoute('/market/inquiries?role=selling')
    await waitFor(() => expect(inbox.router.state.location.pathname).toBe('/messages'))
    expect(inbox.router.state.location.search).toBe('?show=selling')
  })
})
