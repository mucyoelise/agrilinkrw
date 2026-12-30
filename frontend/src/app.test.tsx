import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { healthy } from '@/test/fixtures'
import { mockApi, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

const anonymous: Routes = {
  'GET /auth/me/': [403, { detail: 'Authentication credentials were not provided.' }],
  'GET /health/': [200, healthy],
}

describe('landing page (signed out)', () => {
  it('renders the shell, sign-up calls to action and an honest scope notice', async () => {
    mockApi(anonymous)
    renderRoute('/')

    expect(await screen.findByRole('heading', { level: 1, name: /welcome/i })).toBeInTheDocument()
    expect(screen.getByText(/no payments, deliveries or SMS/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      '/register',
    )
    expect(await screen.findByText('Operational')).toBeInTheDocument()
  })

  it('calls the versioned health endpoint with same-origin credentials', async () => {
    const { spy } = mockApi(anonymous)
    renderRoute('/')

    await screen.findByText('Operational')
    const call = spy.mock.calls.find(([url]) => String(url) === '/api/v1/health/')
    expect(call?.[1]?.credentials).toBe('same-origin')
  })

  it('shows a degraded state when the database is unavailable (HTTP 503)', async () => {
    mockApi({
      ...anonymous,
      'GET /health/': [503, { ...healthy, status: 'degraded', database: 'unavailable' }],
    })
    renderRoute('/')

    expect(await screen.findByText('Degraded')).toBeInTheDocument()
    expect(screen.getByText(/database is unavailable/i)).toBeInTheDocument()
  })

  it('shows an error state and recovers on retry when the API is unreachable', async () => {
    let healthUp = false
    mockApi({
      ...anonymous,
      'GET /health/': () => (healthUp ? [200, healthy] : [502, 'Bad gateway']),
    })
    renderRoute('/')

    expect(await screen.findByText(/could not be reached/i)).toBeInTheDocument()
    healthUp = true
    await userEvent.click(screen.getByRole('button', { name: /check again/i }))
    expect(await screen.findByText('Operational')).toBeInTheDocument()
  })
})

describe('localization', () => {
  it('switches to Kinyarwanda, shows the draft notice and translates the page', async () => {
    mockApi(anonymous)
    renderRoute('/')
    await screen.findByRole('heading', { level: 1 })

    await userEvent.selectOptions(screen.getByLabelText('Language'), 'rw')

    expect(await screen.findByText(/imbanzirizamushinga; aracyategereje/i)).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('rw')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/murakaza neza/i)
    expect(screen.getByText(/^Verisiyo ikiri kubakwa/)).toBeInTheDocument()
  })
})

describe('routing', () => {
  it('renders a not-found page for unknown routes', async () => {
    mockApi(anonymous)
    renderRoute('/does-not-exist')

    expect(screen.getByRole('heading', { name: /page not found/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /go to home page/i })).toHaveAttribute('href', '/')
    await waitFor(() => expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument())
  })
})
