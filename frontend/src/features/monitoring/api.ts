import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import type { PlatformRole } from '@/features/auth/api'
import type { FarmRole, FarmType } from '@/features/farms/api'
import { toQuery } from '@/features/farms/records'
import { api, type Paginated } from '@/lib/api'

type ProfileCounts = { total: number; not_reviewed: number; suspended: number }
export type SignupDay = { date: string; count: number }

export type MonitoringOverview = {
  generated_at: string
  system: {
    version: string
    database_latency_ms: number
    database_size_bytes: number
    debug: boolean
    email_provider: string
    media_storage: string
    registration_restricted: boolean
  }
  users: {
    total: number
    pending: number
    /** Missing while an older API is still running during a deployment. */
    role_requests?: number
    new_last_7_days: number
    signed_in_last_30_days: number
    unconfirmed_email: number
    deactivated: number
    administrators: number
    by_role: Record<PlatformRole, number>
  }
  signups: SignupDay[]
  farms: {
    total: number
    new_last_7_days: number
    by_type: Record<'crop' | 'livestock' | 'mixed', number>
    growing_cycles: number
    tracked_animals: number
    animal_batches: number
  }
  marketplace: {
    shops: ProfileCounts
    published_listings: number
    inquiries_waiting: number
    orders: Record<'confirmed' | 'fulfilled' | 'completed' | 'cancelled', number>
  }
  transport: { providers: ProfileCounts; open_requests: number; total_requests: number }
  community: { published_articles: number; questions: number; open_reports: number }
  /** Missing while an older API is still running during a deployment. */
  cooperatives?: {
    approved: number
    new_last_7_days: number
    pending: number
    suspended: number
    members: number
    centres: number
    districts: number
  }
}

/** Platform totals; refreshed every minute while the page is open. */
export function useMonitoring(enabled: boolean) {
  return useQuery({
    queryKey: ['monitoring', 'overview'],
    queryFn: () => api.get<MonitoringOverview>('/monitoring/overview/'),
    enabled,
    refetchInterval: 60_000,
  })
}

export type ApprovalStatus = 'pending' | 'approved' | 'rejected'
export type AdminAccount = {
  id: number
  full_name: string
  email: string
  email_verified: boolean
  phone_number: string
  roles: PlatformRole[]
  farms: { id: number; name: string; role: FarmRole }[]
  approval_status: ApprovalStatus
  is_active: boolean
  is_system_admin: boolean
  date_joined: string
  last_login: string | null
}
export type AdminFarm = {
  id: number
  name: string
  farm_type: FarmType
  district: string
  province: string
  area_hectares: string | null
  owners: string[]
  members: number
  plots: number
  growing_cycles: number
  animals: number
  created_at: string
}
export type MonitoringReport = {
  generated_at: string
  farm_count: number
  livestock: { species: string; animals: number; in_batches: number; total: number }[]
  crops: { crop: string; cycles: number; farms: number }[]
  districts: {
    district: string
    province: string
    farms: number
    crop: number
    livestock: number
    mixed: number
  }[]
}

type Filters = Record<string, string | number | undefined>

export function useAdminAccounts(filters: Filters) {
  const query = toQuery(filters)
  return useQuery({
    queryKey: ['monitoring', 'accounts', query],
    queryFn: () => api.get<Paginated<AdminAccount>>(`/monitoring/accounts/${query}`),
    placeholderData: (previous) => previous,
  })
}

export function useDecideRegistration() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, decision }: { id: number; decision: 'approve' | 'reject' }) =>
      api.post<{ detail: string }>(`/monitoring/accounts/${id}/decision/`, { decision }),
    // Also after an error: another administrator may have decided already.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['monitoring'] }),
  })
}

export function useAdminFarms(filters: Filters) {
  const query = toQuery(filters)
  return useQuery({
    queryKey: ['monitoring', 'farms', query],
    queryFn: () => api.get<Paginated<AdminFarm>>(`/monitoring/farms/${query}`),
    placeholderData: (previous) => previous,
  })
}

export function useMonitoringReport() {
  return useQuery({
    queryKey: ['monitoring', 'report'],
    queryFn: () => api.get<MonitoringReport>('/monitoring/report/'),
  })
}

// --- Reviews of shops and transport companies (DEC-64) ------------------------------------------
export type ReviewKind = 'shop' | 'transport'
export type ReviewItem = {
  kind: ReviewKind
  id: number
  name: string
  description: string
  /** Null for transport companies. */
  seller_type: string | null
  /** Empty for shops. */
  vehicle_types: string[]
  district: string
  province: string
  owner: { full_name: string; email: string; email_verified: boolean; phone_number: string }
  reviewed: boolean
  reviewed_at: string | null
  reviewed_by: string | null
  suspended: boolean
  created_at: string
  /** Newest first. Empty for badges given before decisions were recorded. */
  history: { approved: boolean; note: string; decided_by: string | null; decided_at: string }[]
}

export function useReviews(filters: Filters) {
  const query = toQuery(filters)
  return useQuery({
    queryKey: ['monitoring', 'reviews', query],
    queryFn: () => api.get<Paginated<ReviewItem>>(`/monitoring/reviews/${query}`),
    placeholderData: (previous) => previous,
  })
}

export function useDecideReview() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      kind,
      id,
      ...input
    }: {
      kind: ReviewKind
      id: number
      decision: 'approve' | 'remove'
      note: string
    }) => api.post<{ detail: string }>(`/monitoring/reviews/${kind}/${id}/decision/`, input),
    // Refreshes the menu counter and the overview too. Not awaited: the refreshed list drops the
    // row, and its success message must be sent before that.
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['monitoring'] })
    },
  })
}

// --- Cooperatives (DEC-65) ----------------------------------------------------------------------
export type AdminCooperative = {
  id: number
  name: string
  description: string
  district: string
  province: string
  address: string
  registration_number: string
  status: ApprovalStatus
  applicant: ReviewItem['owner'] | null
  decided_by: string | null
  decided_at: string | null
  decision_note: string
  suspended: boolean
  members: number
  managers: number
  join_requests: number
  centres: number
  announcements: number
  created_at: string
}

export function useAdminCooperatives(filters: Filters) {
  const query = toQuery(filters)
  return useQuery({
    queryKey: ['monitoring', 'cooperatives', query],
    queryFn: () => api.get<Paginated<AdminCooperative>>(`/monitoring/cooperatives/${query}`),
    placeholderData: (previous) => previous,
  })
}

export function useDecideCooperative() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...input }: { id: number; decision: 'approve' | 'reject'; note: string }) =>
      api.post<{ detail: string }>(`/monitoring/cooperatives/${id}/decision/`, input),
    // Not awaited, so the success message is sent before the refreshed list drops the row.
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['monitoring'] })
    },
  })
}
export function useSuspendCooperative() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, suspended }: { id: number; suspended: boolean }) =>
      api.post<{ detail: string }>(`/monitoring/cooperatives/${id}/suspension/`, { suspended }),
    // Also after a refusal: another administrator may have changed it first.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['monitoring'] })
    },
  })
}

// --- Role requests (DEC-66) ---------------------------------------------------------------------
export type AdminRoleRequest = {
  id: number
  person: ReviewItem['owner']
  current_roles: PlatformRole[]
  role: PlatformRole
  reason: string
  status: ApprovalStatus
  created_at: string
  decided_at: string | null
  decided_by: string | null
  decision_note: string
}

export function useAdminRoleRequests(filters: Filters) {
  const query = toQuery(filters)
  return useQuery({
    queryKey: ['monitoring', 'role-requests', query],
    queryFn: () => api.get<Paginated<AdminRoleRequest>>(`/monitoring/role-requests/${query}`),
    placeholderData: (previous) => previous,
  })
}

export function useDecideRoleRequest() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...input }: { id: number; decision: 'approve' | 'reject'; note: string }) =>
      api.post<{ detail: string }>(`/monitoring/role-requests/${id}/decision/`, input),
    // Not awaited, so the success message is sent before the refreshed list drops the row.
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['monitoring'] })
    },
  })
}
