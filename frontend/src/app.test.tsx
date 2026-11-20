import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderRoute } from '@/test/render'

function mockFetch(status: number, body: unknown) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}

const healthy = {
  status: 'ok',
  database: 'ok',
  version: '0.1.0',
  time: '2026-11-20T10:00:00+02:00',
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('home page', () => {
  it('renders the shell and an honest foundation notice', async () => {
    mockFetch(200, healthy)
    renderRoute('/')

    expect(screen.getByRole('heading', { level: 1, name: /welcome/i })).toBeInTheDocument()
    expect(screen.getByText(/not built yet/i)).toBeInTheDocument()
    expect(await screen.findByText('Operational')).toBeInTheDocument()
  })

  it('calls the versioned health endpoint with same-origin credentials', async () => {
    const fetchSpy = mockFetch(200, healthy)
    renderRoute('/')

    await waitFor(() => expect(fetchSpy).toHaveBeenCalled())
    const [url, init] = fetchSpy.mock.calls[0]
    expect(url).toBe('/api/v1/health/')
    expect(init?.credentials).toBe('same-origin')
  })

  it('shows a degraded state when the database is unavailable (HTTP 503)', async () => {
    mockFetch(503, { ...healthy, status: 'degraded', database: 'unavailable' })
    renderRoute('/')

    expect(await screen.findByText('Degraded')).toBeInTheDocument()
    expect(screen.getByText(/database is unavailable/i)).toBeInTheDocument()
  })

  it('shows an error state and recovers on retry when the API is unreachable', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('offline'))
    renderRoute('/')

    expect(await screen.findByText(/could not be reached/i)).toBeInTheDocument()

    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify(healthy), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    await userEvent.click(screen.getByRole('button', { name: /check again/i }))
    expect(await screen.findByText('Operational')).toBeInTheDocument()
  })
})

describe('localization', () => {
  it('switches to Kinyarwanda, shows the review notice and falls back to English', async () => {
    mockFetch(200, healthy)
    renderRoute('/')

    await userEvent.selectOptions(screen.getByLabelText('Language'), 'rw')

    expect(await screen.findByText(/pending review by native speakers/i)).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('rw')
    // Untranslated keys fall back to English rather than showing raw keys.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/welcome/i)
  })
})

describe('routing', () => {
  it('renders a not-found page for unknown routes', async () => {
    mockFetch(200, healthy)
    renderRoute('/does-not-exist')

    expect(screen.getByRole('heading', { name: /page not found/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /go to home page/i })).toHaveAttribute('href', '/')
  })
})
