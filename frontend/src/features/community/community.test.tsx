import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { makeUser } from '@/test/fixtures'
import { mockApi, paginated, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

import type { Article, CommunityMe, Question, QueueItem } from './api'

const signedIn = (me: Partial<CommunityMe> = {}): Routes => ({
  'GET /auth/me/': [200, makeUser({ id: 2 })],
  'GET /farms/?page_size=100': [200, paginated([])],
  'GET /marketplace/notifications/': [200, { buying: 0, selling: 0, total: 0 }],
  'GET /transport/notifications/': [200, { provider: 0, requester: 0, total: 0 }],
  'GET /community/me/': [
    200,
    { is_moderator: false, expert_field: null, open_reports: null, ...me },
  ],
})

const expertAuthor = { name: 'Grace M.', expert_field: 'agronomist' as const }

function question(overrides: Partial<Question> = {}): Question {
  return {
    id: 4,
    title: 'Yellow leaves on beans?',
    topics: ['crops'],
    language: 'en',
    author: { name: 'Aline U.', expert_field: null },
    mine: false,
    answer_count: 1,
    created_at: '2026-11-23T08:00:00Z',
    last_activity_at: '2026-11-23T09:00:00Z',
    body: 'After rain, leaves turn yellow.\n\nWhat should I do?',
    answers: [
      {
        id: 9,
        body: 'Likely nitrogen shortage.',
        language: 'en',
        author: expertAuthor,
        mine: false,
        created_at: '2026-11-23T09:00:00Z',
        updated_at: '2026-11-23T09:00:00Z',
      },
    ],
    ...overrides,
  }
}

const article: Article = {
  id: 7,
  title: 'Managing late blight',
  summary: 'Spot it early.',
  topics: ['pests'],
  language: 'rw',
  language_reviewed: false,
  author: expertAuthor,
  mine: false,
  published_at: '2026-11-23T08:00:00Z',
  updated_at: '2026-11-23T08:00:00Z',
  body: 'Para one.\n\n<script>alert(1)</script>',
}

afterEach(() => vi.restoreAllMocks())

describe('community', () => {
  it('lets visitors browse questions with the advice note', async () => {
    mockApi({
      'GET /auth/me/': [403, {}],
      'GET /community/questions/': [200, paginated([question()])],
    })
    renderRoute('/community')
    const link = await screen.findByRole('link', { name: 'Yellow leaves on beans?' })
    expect(link).toHaveAttribute('href', '/community/questions/4')
    expect(screen.getByText('1 answer')).toBeInTheDocument()
    expect(screen.getByText(/They are not a diagnosis/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Ask a question' })).not.toBeInTheDocument()
  })

  it('shows expert badges and posts an answer', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...signedIn(),
      'GET /community/questions/4/': [200, question()],
      'POST /community/questions/4/answers/': [200, question()],
    })
    renderRoute('/community/questions/4')

    const answers = await screen.findByRole('region', { name: '1 answer' })
    expect(within(answers).getByText('AgriLink expert · Agronomist')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Post answer' }))
    expect(screen.getByText('This field is required.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Your answer'), 'Add compost.')
    await user.click(screen.getByRole('button', { name: 'Post answer' }))
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
        body: 'Add compost.',
        language: 'en',
      }),
    )
  })

  it('reports an answer with a reason', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...signedIn(),
      'GET /community/questions/4/': [200, question()],
      'POST /community/answers/9/report/': [201, { id: 1, status: 'open' }],
    })
    renderRoute('/community/questions/4')

    const answers = await screen.findByRole('region', { name: '1 answer' })
    const reportButtons = screen.getAllByRole('button', { name: 'Report' })
    expect(reportButtons).toHaveLength(2) // question and answer (not own)
    await user.click(within(answers).getByRole('button', { name: 'Report' }))
    await user.selectOptions(
      within(answers).getByLabelText('Why are you reporting this?'),
      'harmful',
    )
    await user.click(within(answers).getByRole('button', { name: 'Send report' }))
    expect(await within(answers).findByText(/A moderator will look at it/)).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ reason: 'harmful', note: '' })
  })

  it('asks a question with topics', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...signedIn(),
      'POST /community/questions/': [201, question({ id: 12 })],
      'GET /community/questions/12/': [200, question({ id: 12 })],
    })
    const { router } = renderRoute('/community/ask')

    await user.type(await screen.findByLabelText('Title'), 'Yellow leaves on beans?')
    await user.type(screen.getByLabelText('Details'), 'After rain.')
    await user.click(screen.getByRole('button', { name: 'Post question' }))
    expect(screen.getByText('Choose at least one topic.')).toBeInTheDocument()
    await user.click(screen.getByLabelText('Crop growing'))
    await user.click(screen.getByLabelText('Soil and fertility'))
    await user.click(screen.getByLabelText('Pests and crop diseases'))
    expect(screen.getByLabelText('Animal health')).toBeDisabled() // max 3
    await user.click(screen.getByRole('button', { name: 'Post question' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/community/questions/12'))
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      title: 'Yellow leaves on beans?',
      body: 'After rain.',
      topics: ['crops', 'soil', 'pests'],
      language: 'en',
    })
  })

  it('renders article text as plain text and lets moderators mark Kinyarwanda reviewed', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...signedIn({ is_moderator: true, open_reports: 0 }),
      'GET /community/articles/7/': [200, article],
      'POST /community/moderation/article/7/': [200, { item: {} }],
    })
    renderRoute('/community/articles/7')

    expect(await screen.findByText('<script>alert(1)</script>')).toBeInTheDocument()
    expect(document.querySelector('article script')).toBeNull()
    expect(screen.getByText('Kinyarwanda not reviewed yet')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Mark Kinyarwanda reviewed' }))
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
        action: 'language_reviewed',
        reason: '',
      }),
    )
  })

  it('moderators hide reported content only with a reason', async () => {
    const user = userEvent.setup()
    const item: QueueItem = {
      kind: 'question',
      id: 4,
      question_id: null,
      title: 'Buy cheap fertilizer here',
      excerpt: 'Call me',
      author: 'Spam S.',
      language: 'en',
      hidden: false,
      hidden_reason: '',
      open_reports: 2,
      reports: [
        { reason: 'spam', note: 'Advert', created_at: '2026-11-23T08:00:00Z' },
        { reason: 'spam', note: '', created_at: '2026-11-23T08:10:00Z' },
      ],
    }
    const { calls } = mockApi({
      ...signedIn({ is_moderator: true, open_reports: 2 }),
      'GET /community/moderation/queue/': [200, { results: [item] }],
      'GET /community/moderation/log/?page_size=50': [200, paginated([])],
      'POST /community/moderation/question/4/': [200, { item: { ...item, hidden: true } }],
    })
    renderRoute('/community/moderation')

    expect(await screen.findByText('Buy cheap fertilizer here')).toBeInTheDocument()
    expect(screen.getByText('2 reports')).toBeInTheDocument()
    expect(screen.getByText(/Spam or advertising: Advert/)).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: /Community 2 open reports/ })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Hide' }))
    expect(screen.getByText('Give a reason before hiding.')).toBeInTheDocument()
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0)
    await user.type(screen.getByLabelText('Reason'), 'Advertising')
    await user.click(screen.getByRole('button', { name: 'Hide' }))
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
        action: 'hide',
        reason: 'Advertising',
      }),
    )
  })

  it('keeps non-moderators out of the moderation page', async () => {
    mockApi(signedIn())
    renderRoute('/community/moderation')
    expect(
      await screen.findByText('Only AgriLink moderators can open this page.'),
    ).toBeInTheDocument()
  })
})
