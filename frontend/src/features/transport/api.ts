import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { meKey } from '@/features/auth/api'
import { toQuery } from '@/features/farms/records'
import { api, apiFetch, type Paginated } from '@/lib/api'

export const VEHICLE_TYPES = [
  'motorbike',
  'car',
  'small_truck',
  'large_truck',
  'refrigerated',
  'livestock',
] as const
export type VehicleType = (typeof VEHICLE_TYPES)[number]

type AreaRef = { id: number; name: string }

export type PublicProvider = {
  id: number
  business_name: string
  description: string
  base_district: AreaRef
  service_districts: AreaRef[]
  vehicle_types: VehicleType[]
  max_load_kg: number | null
  accepting_requests: boolean
  reviewed: boolean
  completed_jobs: number
}

export type MyProvider = {
  id: number
  business_name: string
  description: string
  base_district: number
  base_district_name: string
  service_districts: number[]
  service_district_names: AreaRef[]
  vehicle_types: VehicleType[]
  max_load_kg: number | null
  accepting_requests: boolean
  review_status: 'not_reviewed' | 'reviewed'
  suspended: boolean
  created_at: string
}

export type ProviderInput = {
  business_name: string
  description: string
  base_district: number
  service_districts: number[]
  vehicle_types: VehicleType[]
  max_load_kg: number | null
  accepting_requests: boolean
}

export type RequestStatus =
  'requested' | 'quoted' | 'scheduled' | 'picked_up' | 'delivered' | 'declined' | 'cancelled'
export type RequestAction =
  'quote' | 'decline' | 'accept' | 'pickup' | 'deliver' | 'cancel' | 'finance'

export type TransportRequest = {
  id: number
  role: 'requester' | 'provider'
  counterpart: string
  pickup_district: AreaRef
  dropoff_district: AreaRef
  preferred_date: string
  load_description: string
  status: RequestStatus
  quote_rwf: string | null
  needs_action: boolean
  created_at: string
  updated_at: string
}

export type TransportRequestDetail = TransportRequest & {
  provider: { id: number; business_name: string }
  pickup_details: string
  dropoff_details: string
  load_weight_kg: string | null
  order: { id: number; title: string } | null
  quote_note: string
  quoted_at: string | null
  scheduled_at: string | null
  picked_up_at: string | null
  delivered_at: string | null
  closed_at: string | null
  close_reason: string
  events: {
    id: number
    event: string
    by: 'me' | 'requester' | 'provider'
    from_status: string
    to_status: string
    note: string
    created_at: string
  }[]
  actions: RequestAction[]
  finance: {
    farm_id: number
    farm_name: string
    transaction_id: number
    kind: 'income' | 'expense'
    category: string
    amount_rwf: string
    date: string
  } | null
  /** The chat between the two parties. */
  chat: number | null
}

export type RequestInput = {
  pickup_district: number
  pickup_details: string
  dropoff_district: number
  dropoff_details: string
  preferred_date: string
  load_description: string
  load_weight_kg: string | null
  order: number | null
}

export const transportKeys = {
  all: ['transport'] as const,
  providers: (query: string) => ['transport', 'providers', query] as const,
  provider: (id: number) => ['transport', 'provider', id] as const,
  mine: ['transport', 'me'] as const,
  dashboard: ['transport', 'dashboard'] as const,
  requests: (query: string) => ['transport', 'requests', query] as const,
  request: (id: number) => ['transport', 'request', id] as const,
  notifications: ['transport', 'notifications'] as const,
  allChats: ['transport', 'chats'] as const,
  chats: (query: string) => ['transport', 'chats', query] as const,
  chat: (id: number) => ['transport', 'chat', id] as const,
}

function useTransportMutation<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      // A first profile opens the transport company portal.
      void queryClient.invalidateQueries({ queryKey: meKey })
      void queryClient.invalidateQueries({ queryKey: transportKeys.all })
      void queryClient.invalidateQueries({ queryKey: ['farms'] })
    },
  })
}

export function useProviders(filters: { district?: number; vehicle?: string; q?: string }) {
  const query = toQuery({ ...filters, page_size: 50 })
  return useQuery({
    queryKey: transportKeys.providers(query),
    queryFn: () => api.get<Paginated<PublicProvider>>(`/transport/providers/${query}`),
    placeholderData: (previous) => previous,
  })
}

export function useProvider(id: number) {
  return useQuery({
    queryKey: transportKeys.provider(id),
    queryFn: () => api.get<PublicProvider>(`/transport/providers/${id}/`),
    enabled: Number.isInteger(id) && id > 0,
  })
}

export function useMyProvider(enabled = true) {
  return useQuery({
    queryKey: transportKeys.mine,
    queryFn: () => api.get<MyProvider>('/transport/me/provider/'),
    enabled,
    retry: false,
  })
}

export function useSaveProvider(exists: boolean) {
  return useTransportMutation((input: ProviderInput) =>
    exists
      ? api.patch<MyProvider>('/transport/me/provider/', input)
      : api.post<MyProvider>('/transport/me/provider/', input),
  )
}

export function useCreateRequest(providerId: number) {
  return useTransportMutation((input: RequestInput) =>
    api.post<TransportRequestDetail>(`/transport/providers/${providerId}/requests/`, input),
  )
}

export type TransportDashboard = {
  provider: MyProvider
  counts: Record<'requested' | 'quoted' | 'scheduled' | 'picked_up' | 'delivered', number>
  delivered_last_30_days: number
  value_last_30_days_rwf: string
  to_do: TransportRequest[]
}

export function useTransportDashboard() {
  return useQuery({
    queryKey: transportKeys.dashboard,
    queryFn: () => api.get<TransportDashboard>('/transport/me/dashboard/'),
    retry: false,
  })
}

export function useSetAccepting() {
  return useTransportMutation((accepting_requests: boolean) =>
    api.patch<MyProvider>('/transport/me/provider/', { accepting_requests }),
  )
}

export function useTransportRequests(role: 'requester' | 'provider', order?: number) {
  const query = toQuery({ role, order, page_size: 100 })
  return useQuery({
    queryKey: transportKeys.requests(query),
    queryFn: () => api.get<Paginated<TransportRequest>>(`/transport/requests/${query}`),
  })
}

export function useTransportRequest(id: number) {
  return useQuery({
    queryKey: transportKeys.request(id),
    queryFn: () => api.get<TransportRequestDetail>(`/transport/requests/${id}/`),
    enabled: Number.isInteger(id) && id > 0,
  })
}

export type RequestChange =
  | { action: 'accept' | 'pickup' | 'deliver' }
  | { action: 'quote'; price_rwf: string; note: string }
  | { action: 'decline' | 'cancel'; reason: string }
  | { action: 'finance'; farm: number }
  | { action: 'unfinance' }

export function useRequestChange(id: number) {
  return useTransportMutation((change: RequestChange) => {
    const base = `/transport/requests/${id}`
    const { action, ...body } = change
    if (action === 'unfinance') {
      return apiFetch<TransportRequestDetail>(`${base}/finance/`, { method: 'DELETE' })
    }
    return api.post<TransportRequestDetail>(
      `${base}/${action}/`,
      Object.keys(body).length > 0 ? body : undefined,
    )
  })
}

export type TransportNotifications = {
  provider: number
  requester: number
  total: number
  /** Unread chats: with companies (requester) and with customers (provider). */
  messages?: { requester: number; provider: number }
}

export function useTransportNotifications(enabled: boolean) {
  return useQuery({
    queryKey: transportKeys.notifications,
    queryFn: () => api.get<TransportNotifications>('/transport/notifications/'),
    enabled,
    refetchInterval: 30_000,
  })
}
