import i18n from '@/i18n'

import { idleMs } from './activity'

/**
 * Same-origin API client. Session cookies are sent automatically; unsafe methods include
 * Django's CSRF token (fetched once from /auth/csrf/ when the cookie is missing).
 */
export const API_BASE = '/api/v1'

export class ApiError extends Error {
  readonly status: number
  readonly body: unknown

  constructor(status: number, body: unknown) {
    super(`API request failed with status ${status}`)
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
}

export function readCookie(name: string): string | undefined {
  return document.cookie
    .split('; ')
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1)
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

async function ensureCsrfToken(): Promise<string | undefined> {
  let token = readCookie('csrftoken')
  if (!token) {
    await fetch(`${API_BASE}/auth/csrf/`, { credentials: 'same-origin' })
    token = readCookie('csrftoken')
  }
  return token ? decodeURIComponent(token) : undefined
}

/**
 * Give up on a request after this long, so a stalled mobile connection shows the network error
 * (with "Try again") instead of a spinner that never ends. Uploads get longer.
 */
export const REQUEST_TIMEOUT_MS = 20_000
export const UPLOAD_TIMEOUT_MS = 90_000

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase()
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  // The server writes its messages in the language on screen.
  headers.set('Accept-Language', i18n.language)
  // Lets the server tell background refreshes from someone using the app (DEC-69).
  headers.set('X-Idle-Seconds', String(Math.ceil(idleMs() / 1000)))
  if (!SAFE_METHODS.has(method)) {
    const csrf = await ensureCsrfToken()
    if (csrf) headers.set('X-CSRFToken', csrf)
  }

  const timeout = init.body instanceof FormData ? UPLOAD_TIMEOUT_MS : REQUEST_TIMEOUT_MS
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    method,
    headers,
    credentials: 'same-origin',
    signal: init.signal ?? AbortSignal.timeout(timeout),
  })

  if (response.status === 204) return undefined as T
  const isJson = response.headers.get('content-type')?.includes('application/json')
  const body: unknown = isJson ? await response.json() : await response.text()
  if (!response.ok) throw new ApiError(response.status, body)
  return body as T
}

function withJson(method: string, body?: unknown): RequestInit {
  return body === undefined
    ? { method }
    : { method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }
}

export const api = {
  get: <T>(path: string) => apiFetch<T>(path),
  /** multipart/form-data upload; the browser sets the boundary header. */
  upload: <T>(path: string, form: FormData) => apiFetch<T>(path, { method: 'POST', body: form }),
  post: <T>(path: string, body?: unknown) => apiFetch<T>(path, withJson('POST', body)),
  patch: <T>(path: string, body: unknown) => apiFetch<T>(path, withJson('PATCH', body)),
  delete: (path: string) => apiFetch<void>(path, { method: 'DELETE' }),
}

export type Paginated<T> = {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

export function isApiError(error: unknown, ...statuses: number[]): error is ApiError {
  return error instanceof ApiError && (statuses.length === 0 || statuses.includes(error.status))
}
