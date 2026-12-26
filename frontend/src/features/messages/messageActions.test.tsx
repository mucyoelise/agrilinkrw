import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import type { ChatMessage, InquiryDetail, InquiryListItem } from '@/features/marketplace/api'
import type { TransportChatDetail, TransportChatListItem } from '@/features/transport/chats'
import { makeUser, plainMessage } from '@/test/fixtures'
import { mockApi, paginated, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

const at = '2026-12-24T08:00:00Z'

const mine: ChatMessage = {
  ...plainMessage,
  id: 1,
  from_me: true,
  sender: 'Aline U.',
  body: 'Can you deliver it?',
  created_at: at,
}
const theirs: ChatMessage = {
  ...plainMessage,
  id: 2,
  from_me: false,
  sender: "Jean's Fresh Farm",
  body: 'Yes, tomorrow',
  created_at: '2026-12-24T09:00:00Z',
}

const row: InquiryListItem = {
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
  quantity_wanted: null,
  unread: false,
  last_message_at: at,
  created_at: at,
  closed_at: null,
  preview: { kind: 'message', from_me: true, text: 'Can you deliver it?' },
}

const chat = (overrides: Partial<InquiryDetail> = {}): InquiryDetail => ({
  ...row,
  available_quantity: '2000.000',
  offers: [],
  messages: [mine, theirs],
  ...overrides,
})

const transportRow: TransportChatListItem = {
  id: 5,
  role: 'requester',
  counterpart: 'Musanze Movers',
  provider: { id: 3, business_name: 'Musanze Movers', accepting_requests: true, suspended: false },
  unread: false,
  last_message_at: at,
  created_at: at,
  preview: { kind: 'message', from_me: true, text: 'Hi' },
}
const transportChat: TransportChatDetail = {
  ...transportRow,
  messages: [{ ...mine, id: 70 }],
  requests: [],
}

const routes = (detail = chat()): Routes => ({
  'GET /auth/me/': [200, makeUser({ id: 2 })],
  'GET /farms/': [200, paginated([])],
  'GET /marketplace/notifications/': [200, { buying: 0, selling: 0, total: 0 }],
  'GET /transport/notifications/': [200, { provider: 0, requester: 0, total: 0 }],
  'GET /marketplace/me/profile/': [404, {}],
  'GET /transport/me/provider/': [404, {}],
  'GET /marketplace/inquiries/': [
    200,
    paginated([
      row,
      { ...row, id: 10, counterpart: 'Closed Shop', status: 'closed' },
      { ...row, id: 11, role: 'seller', counterpart: 'Eric N.' },
    ]),
  ],
  'GET /transport/chats/': [200, paginated([transportRow])],
  'GET /marketplace/inquiries/9/': [200, detail],
  'GET /transport/chats/5/': [200, transportChat],
})

const posts = (calls: { method: string; path: string; body: unknown }[]) =>
  calls.filter((c) => c.method === 'POST').map(({ path, body }) => ({ path, body }))

/** Opens the actions of the nth message. */
async function openActions(user: ReturnType<typeof userEvent.setup>, n: number) {
  const log = await screen.findByRole('log')
  await user.click(within(log).getAllByRole('button', { name: 'Message actions' })[n]!)
  return within(log).getByRole('group', { name: 'Message actions' })
}

describe('message actions', () => {
  it('replies to my own message and quotes it', async () => {
    const user = userEvent.setup()
    const answer: ChatMessage = {
      ...mine,
      id: 3,
      body: 'To Musanze town',
      reply_to: { id: 1, from_me: true, sender: 'Aline U.', body: 'Can you deliver it?' },
      created_at: '2026-12-24T10:00:00Z',
    }
    const { calls } = mockApi({
      ...routes(),
      'POST /marketplace/inquiries/9/messages/': [201, chat({ messages: [mine, theirs, answer] })],
    })
    renderRoute('/messages/9')

    await user.click(within(await openActions(user, 0)).getByRole('button', { name: 'Reply' }))
    const box = screen.getByLabelText('Write a message')
    expect(box).toHaveFocus()
    expect(screen.getByText('Replying to yourself')).toBeInTheDocument()
    await user.type(box, 'To Musanze town{Enter}')

    const quote = await screen.findByRole('button', {
      name: /In reply to\s*You\s*Can you deliver it/,
    })
    expect(quote).toBeInTheDocument()
    expect(posts(calls)).toEqual([
      {
        path: '/marketplace/inquiries/9/messages/',
        body: { message: 'To Musanze town', reply_to: 1 },
      },
    ])
    expect(screen.queryByText('Replying to yourself')).not.toBeInTheDocument()
  })

  it('cancels a reply', async () => {
    const user = userEvent.setup()
    mockApi(routes())
    renderRoute('/messages/9')
    await user.click(within(await openActions(user, 1)).getByRole('button', { name: 'Reply' }))
    expect(screen.getByText("Replying to Jean's Fresh Farm")).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel reply' }))
    expect(screen.queryByText("Replying to Jean's Fresh Farm")).not.toBeInTheDocument()
  })

  it('adds and removes a reaction', async () => {
    const user = userEvent.setup()
    const path = '/marketplace/inquiries/9/messages/1/reaction/'
    const { calls } = mockApi({
      ...routes(),
      [`POST ${path}`]: (body) => {
        const { emoji } = body as { emoji: string | null }
        const reactions = emoji ? [{ emoji, from_me: true }] : []
        return [200, chat({ messages: [{ ...mine, reactions }, theirs] })]
      },
    })
    renderRoute('/messages/9')

    await user.click(within(await openActions(user, 0)).getByRole('button', { name: 'Heart' }))
    expect(await screen.findByText('You reacted: Heart')).toBeInTheDocument()
    const heart = within(await openActions(user, 0)).getByRole('button', { name: 'Heart' })
    expect(heart).toHaveAttribute('aria-pressed', 'true')
    await user.click(heart)
    await waitFor(() => expect(screen.queryByText('You reacted: Heart')).not.toBeInTheDocument())
    expect(posts(calls)).toEqual([
      { path, body: { emoji: '❤️' } },
      { path, body: { emoji: null } },
    ])
  })

  it('works in transport chats too', async () => {
    const user = userEvent.setup()
    const path = '/transport/chats/5/messages/70/reaction/'
    const reacted = { ...mine, id: 70, reactions: [{ emoji: '👍', from_me: true }] }
    const { calls } = mockApi({
      ...routes(),
      [`POST ${path}`]: [200, { ...transportChat, messages: [reacted] }],
    })
    renderRoute('/messages/transport/5')
    await user.click(within(await openActions(user, 0)).getByRole('button', { name: 'Thumbs up' }))
    expect(await screen.findByText('You reacted: Thumbs up')).toBeInTheDocument()
    expect(posts(calls)).toEqual([{ path, body: { emoji: '👍' } }])
  })

  it('only forwards from a closed chat', async () => {
    const user = userEvent.setup()
    mockApi(routes(chat({ status: 'closed' })))
    renderRoute('/messages/9')
    const actions = await openActions(user, 0)
    expect(
      within(actions)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Forward'])
  })
})

describe('forwarding', () => {
  const source = { forward: { chat: 'product', message: 1 } }

  it('sends to several chats, leaving out this one and closed ones', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...routes(),
      'POST /marketplace/inquiries/11/messages/': [201, chat({ id: 11 })],
      'POST /transport/chats/5/messages/': [201, transportChat],
    })
    renderRoute('/messages/9')
    await user.click(within(await openActions(user, 0)).getByRole('button', { name: 'Forward' }))

    const dialog = screen.getByRole('dialog', { name: 'Forward message' })
    const send = within(dialog).getAllByRole('button', { name: /^Send to/ })
    expect(send.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Send to Eric N., Irish potatoes',
      'Send to Musanze Movers, Transport company',
    ])
    await user.click(send[0]!)
    expect(await within(dialog).findByText('Forwarded to Eric N.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: /^Sent to Eric/ })).toBeDisabled()
    await user.click(within(dialog).getByRole('button', { name: /^Send to Musanze/ }))
    const open = await within(dialog).findByRole('link', { name: 'Open chat' })
    await waitFor(() => expect(open).toHaveAttribute('href', '/messages/transport/5'))
    expect(posts(calls)).toEqual([
      { path: '/marketplace/inquiries/11/messages/', body: source },
      { path: '/transport/chats/5/messages/', body: source },
    ])
    await user.click(within(dialog).getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('finds someone new and starts a chat with them', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...routes(),
      'GET /marketplace/listings/': [
        200,
        paginated([
          { id: 50, title: 'Irish potatoes', seller: { id: 7, shop_name: "Jean's Fresh Farm" } },
          { id: 60, title: 'Kinigi potatoes', seller: { id: 8, shop_name: 'Kinigi Coop' } },
        ]),
      ],
      'GET /transport/providers/': [200, paginated([{ id: 4, business_name: 'Potato Express' }])],
      'POST /transport/providers/4/messages/': [403, { detail: 'Confirm your email address.' }],
      'POST /marketplace/listings/60/inquiries/': [201, chat({ id: 12 })],
    })
    renderRoute('/messages/9')
    await user.click(within(await openActions(user, 0)).getByRole('button', { name: 'Forward' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByRole('searchbox'), 'potato')

    const found = await within(dialog).findByRole('region', { name: 'Start a new chat' })
    // The listing with a running chat is under "Your chats" instead.
    expect(within(found).getAllByRole('button')).toHaveLength(2)
    await user.click(within(found).getByRole('button', { name: /Potato Express/ }))
    expect(await within(dialog).findByText('Confirm your email address.')).toBeInTheDocument()
    await user.click(within(found).getByRole('button', { name: /Kinigi Coop/ }))
    expect(await within(dialog).findByRole('link', { name: 'Open chat' })).toHaveAttribute(
      'href',
      '/messages/12',
    )
    expect(posts(calls).at(-1)).toEqual({
      path: '/marketplace/listings/60/inquiries/',
      body: source,
    })
  })
})
