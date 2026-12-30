import { vi } from 'vitest'

type Reply = [status: number, body?: unknown]
type Handler = Reply | ((body: unknown, url: URL) => Reply | Promise<Reply>)
export type Routes = Record<string, Handler>
export type Call = { method: string; path: string; body: unknown; headers: Headers }

/**
 * Route-based fetch mock. Keys are `"METHOD /path/?query"` (query optional) relative to /api/v1.
 * Unmocked requests fail loudly with HTTP 599 so tests notice them.
 */
export function mockApi(routes: Routes) {
  const calls: Call[] = []
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input), 'http://localhost')
    const method = (init?.method ?? 'GET').toUpperCase()
    const path = url.pathname.replace(/^\/api\/v1/, '')
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, path: path + url.search, body, headers: new Headers(init?.headers) })

    const handler = routes[`${method} ${path}${url.search}`] ?? routes[`${method} ${path}`]
    if (!handler) {
      return json(599, { detail: `Unmocked request: ${method} ${path}${url.search}` })
    }
    const [status, data] = typeof handler === 'function' ? await handler(body, url) : handler
    return status === 204 ? new Response(null, { status }) : json(status, data ?? {})
  })
  return { spy, calls }
}

function json(status: number, data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

export const paginated = <T>(results: T[]) => ({
  count: results.length,
  next: null,
  previous: null,
  results,
})
