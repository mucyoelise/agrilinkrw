import { ApiError, apiFetch } from '@/lib/api'

export type HealthResponse = {
  status: 'ok' | 'degraded'
  database: 'ok' | 'unavailable'
  version: string
  time: string
}

/** Fetch /health/. A 503 still carries a health body, which is returned rather than thrown. */
export async function fetchHealth(): Promise<HealthResponse> {
  try {
    return await apiFetch<HealthResponse>('/health/')
  } catch (error) {
    if (error instanceof ApiError && error.status === 503 && isHealthBody(error.body)) {
      return error.body
    }
    throw error
  }
}

function isHealthBody(body: unknown): body is HealthResponse {
  return typeof body === 'object' && body !== null && 'status' in body && 'database' in body
}
