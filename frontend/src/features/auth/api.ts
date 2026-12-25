import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'

import { rememberIdleSignOut } from '@/lib/activity'
import { api, isApiError } from '@/lib/api'

export type PlatformRole = 'farmer' | 'buyer' | 'supplier' | 'transporter'
export const PLATFORM_ROLES: PlatformRole[] = ['farmer', 'buyer', 'supplier', 'transporter']

export type CurrentUser = {
  id: number
  email: string
  email_verified: boolean
  first_name: string
  last_name: string
  phone_number: string
  phone_verified: boolean
  preferred_language: 'en' | 'rw'
  roles: PlatformRole[]
  date_joined: string
  /** System administrator: gets the admin portal instead of the farmer app (API-enforced). */
  is_system_admin: boolean
  /** Portals this account can open, worked out by the API (DEC-63). */
  portals?: ('system' | 'user' | 'transport' | 'coop')[]
  /** Sign out after this long without activity (DEC-69); the server enforces it too. */
  idle_timeout_seconds?: number
}

export type RegisterInput = {
  email: string
  password: string
  first_name: string
  last_name?: string
  phone_number?: string
  preferred_language?: 'en' | 'rw'
  roles: PlatformRole[]
}

export type ProfileInput = Partial<
  Pick<CurrentUser, 'first_name' | 'last_name' | 'phone_number' | 'preferred_language'>
>

export const meKey = ['auth', 'me'] as const

/** Current user, or `null` when signed out (the API answers 401/403). */
async function fetchMe(): Promise<CurrentUser | null> {
  try {
    return await api.get<CurrentUser>('/auth/me/')
  } catch (error) {
    if (isApiError(error, 401, 403)) return null
    throw error
  }
}

/**
 * Start a new session's cache: keep the (observed) current-user query and replace its data, and
 * drop every other cached query so no data from a previous account is ever shown.
 */
function resetSessionCache(queryClient: QueryClient, user: CurrentUser | null): void {
  queryClient.setQueryData(meKey, user)
  queryClient.removeQueries({
    predicate: (query) => query.queryKey[0] !== meKey[0] || query.queryKey[1] !== meKey[1],
  })
}

export function useCurrentUser() {
  return useQuery({ queryKey: meKey, queryFn: fetchMe, staleTime: 5 * 60_000 })
}

function useSetsCurrentUser<TInput>(fn: (input: TInput) => Promise<CurrentUser>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (user) => {
      queryClient.setQueryData(meKey, user)
    },
  })
}

export function useLogin() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { email: string; password: string }) =>
      api.post<CurrentUser>('/auth/login/', input),
    onSuccess: (user) => {
      rememberIdleSignOut(false)
      resetSessionCache(queryClient, user)
    },
  })
}

/** Creates an account that waits for a system administrator; it does not sign in. */
export function useRegister() {
  return useMutation({
    mutationFn: (input: RegisterInput) => api.post<Detail>('/auth/register/', input),
  })
}

export function useLogout() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api.post<void>('/auth/logout/'),
    onSettled: () => resetSessionCache(queryClient, null),
  })
}

/** Leaves the signed-in screens at once, then ends the session on the server (DEC-69). */
export function useIdleSignOut() {
  const queryClient = useQueryClient()
  return useCallback(() => {
    rememberIdleSignOut(true)
    resetSessionCache(queryClient, null)
    // The server ends inactive sessions by itself, so being offline here is fine.
    api.post<void>('/auth/logout/').catch(() => {})
  }, [queryClient])
}

export function useUpdateProfile() {
  return useSetsCurrentUser((input: ProfileInput) => api.patch<CurrentUser>('/auth/me/', input))
}

type Detail = { detail: string }

export function useChangePassword() {
  return useMutation({
    mutationFn: (input: { current_password: string; new_password: string }) =>
      api.post<Detail>('/auth/password/change/', input),
  })
}

export function useResendVerification() {
  return useMutation({ mutationFn: () => api.post<Detail>('/auth/email/verify/resend/') })
}

export function useRequestPasswordReset() {
  return useMutation({
    mutationFn: (input: { email: string }) => api.post<Detail>('/auth/password/reset/', input),
  })
}

export function useConfirmPasswordReset() {
  return useMutation({
    mutationFn: (input: { uid: string; token: string; new_password: string }) =>
      api.post<Detail>('/auth/password/reset/confirm/', input),
  })
}

export function useVerifyEmail(token: string) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: ['auth', 'verify-email', token],
    enabled: token.length > 0,
    staleTime: Infinity,
    queryFn: async () => {
      const result = await api.post<Detail>('/auth/email/verify/', { token })
      await queryClient.invalidateQueries({ queryKey: meKey })
      return result
    },
  })
}

// --- Asking for another role (DEC-66) -----------------------------------------------------------
export type RoleRequest = {
  id: number
  role: PlatformRole
  reason: string
  status: 'pending' | 'approved' | 'rejected'
  decision_note: string
  created_at: string
  decided_at: string | null
}
const roleRequestsKey = ['auth', 'role-requests'] as const

/** My requests, newest first. */
export function useMyRoleRequests() {
  return useQuery({
    queryKey: roleRequestsKey,
    queryFn: () => api.get<RoleRequest[]>('/auth/me/role-requests/'),
  })
}

export function useRequestRole() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { role: PlatformRole; reason: string }) =>
      api.post<RoleRequest>('/auth/me/role-requests/', input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: roleRequestsKey }),
  })
}
