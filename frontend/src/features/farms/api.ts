import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { meKey } from '@/features/auth/api'
import { api, type Paginated } from '@/lib/api'

import { SECTION_TYPES, type FarmSection } from './section'

export type FarmType = 'crop' | 'livestock' | 'mixed'
export const FARM_TYPES: FarmType[] = ['crop', 'livestock', 'mixed']
export type FarmRole = 'owner' | 'manager' | 'worker'
export const FARM_ROLES: FarmRole[] = ['owner', 'manager', 'worker']

export type AreaRef = { id: number; name: string }

export type Farm = {
  id: number
  name: string
  farm_type: FarmType
  description: string
  area_hectares: string | null
  province: AreaRef
  district: AreaRef
  sector: AreaRef | null
  cell: AreaRef | null
  village: AreaRef | null
  location_details: string
  my_role: FarmRole
  member_count: number
  created_at: string
  updated_at: string
}

export type FarmInput = {
  name: string
  farm_type: FarmType
  description: string
  area_hectares: string | null
  district: number | null
  sector: number | null
  cell: number | null
  village: number | null
  location_details: string
}

export type Membership = {
  id: number
  role: FarmRole
  created_at: string
  user: { id: number; email: string; full_name: string }
}

export type Area = {
  id: number
  name: string
  level: 'province' | 'district' | 'sector' | 'cell' | 'village'
  parent: number | null
  has_children: boolean
}

export const farmKeys = {
  all: ['farms'] as const,
  list: () => [...farmKeys.all, 'list'] as const,
  detail: (id: number) => [...farmKeys.all, 'detail', id] as const,
  members: (id: number) => [...farmKeys.all, 'members', id] as const,
}

/** My farms; `section` asks the API for only the farm types that belong there. */
export function useFarms(section?: FarmSection, enabled = true) {
  const types = section ? `farm_type=${SECTION_TYPES[section].join(',')}&` : ''
  return useQuery({
    queryKey: section ? [...farmKeys.list(), section] : farmKeys.list(),
    queryFn: () => api.get<Paginated<Farm>>(`/farms/?${types}page_size=100`),
    enabled,
  })
}

export function useFarm(id: number) {
  return useQuery({
    queryKey: farmKeys.detail(id),
    queryFn: () => api.get<Farm>(`/farms/${id}/`),
    enabled: Number.isInteger(id) && id > 0,
  })
}

export function useCreateFarm() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: FarmInput) => api.post<Farm>('/farms/', input),
    onSuccess: (farm) => {
      queryClient.setQueryData(farmKeys.detail(farm.id), farm)
      void queryClient.invalidateQueries({ queryKey: farmKeys.list() })
      // A first farm opens the user portal for accounts that only transport.
      void queryClient.invalidateQueries({ queryKey: meKey })
    },
  })
}

export function useUpdateFarm(id: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: Partial<FarmInput>) => api.patch<Farm>(`/farms/${id}/`, input),
    onSuccess: (farm) => {
      queryClient.setQueryData(farmKeys.detail(id), farm)
      void queryClient.invalidateQueries({ queryKey: farmKeys.list() })
    },
  })
}

export function useArchiveFarm(id: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api.delete(`/farms/${id}/`),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: farmKeys.detail(id) })
      void queryClient.invalidateQueries({ queryKey: farmKeys.list() })
    },
  })
}

export function useMembers(farmId: number) {
  return useQuery({
    queryKey: farmKeys.members(farmId),
    queryFn: () => api.get<Paginated<Membership>>(`/farms/${farmId}/members/?page_size=100`),
  })
}

function useMemberMutation<TInput>(farmId: number, fn: (input: TInput) => Promise<unknown>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: farmKeys.members(farmId) })
      void queryClient.invalidateQueries({ queryKey: farmKeys.detail(farmId) })
      void queryClient.invalidateQueries({ queryKey: farmKeys.list() })
    },
  })
}

export function useAddMember(farmId: number) {
  return useMemberMutation(farmId, (input: { email: string; role: FarmRole }) =>
    api.post<Membership>(`/farms/${farmId}/members/`, input),
  )
}

export function useChangeMemberRole(farmId: number) {
  return useMemberMutation(farmId, ({ id, role }: { id: number; role: FarmRole }) =>
    api.patch<Membership>(`/farms/${farmId}/members/${id}/`, { role }),
  )
}

export function useRemoveMember(farmId: number) {
  return useMemberMutation(farmId, (id: number) => api.delete(`/farms/${farmId}/members/${id}/`))
}

export function useAreas(parent: number | null, level?: 'province') {
  const query = level ? `level=${level}` : `parent=${parent}`
  return useQuery({
    queryKey: ['locations', query],
    queryFn: () => api.get<Area[]>(`/locations/?${query}`),
    enabled: level !== undefined || parent !== null,
    staleTime: Infinity, // reference data
  })
}

/** Client-side mirror of the backend role rules, used only to hide unavailable actions. */
export function canManageRole(actor: FarmRole, target: FarmRole): boolean {
  if (actor === 'owner') return true
  if (actor === 'manager') return target === 'worker'
  return false
}
