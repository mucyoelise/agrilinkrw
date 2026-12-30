import { afterEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'

import { apiFetch, REQUEST_TIMEOUT_MS, UPLOAD_TIMEOUT_MS } from './api'
import { toFormErrors } from './errors'

afterEach(() => vi.restoreAllMocks())

describe('apiFetch on a poor network', () => {
  it('gives every request a timeout, longer for uploads', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }),
    )
    await apiFetch('/health/')
    expect(timeout).toHaveBeenLastCalledWith(REQUEST_TIMEOUT_MS)
    document.cookie = 'csrftoken=abc'
    await apiFetch('/upload/', { method: 'POST', body: new FormData() })
    expect(timeout).toHaveBeenLastCalledWith(UPLOAD_TIMEOUT_MS)
  })

  it('turns a timed-out request into the network message', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(
      new DOMException('The operation timed out.', 'TimeoutError'),
    )
    const error = await apiFetch('/farms/').catch((e: unknown) => e)
    expect(toFormErrors(error, i18n.t.bind(i18n)).form).toMatch(/could not reach/i)
  })
})

describe('language of server messages', () => {
  afterEach(() => i18n.changeLanguage('en'))

  it('asks the server for the language on screen', async () => {
    const fetched = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(
        async () =>
          new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }),
      )
    const sent = () => new Headers(fetched.mock.lastCall?.[1]?.headers).get('Accept-Language')
    await apiFetch('/health/')
    expect(sent()).toBe('en')
    await i18n.changeLanguage('rw')
    await apiFetch('/health/')
    expect(sent()).toBe('rw')
  })
})
