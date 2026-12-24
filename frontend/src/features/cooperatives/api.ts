import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { meKey } from '@/features/auth/api'
import { toQuery } from '@/features/farms/records'
import { api, type Paginated } from '@/lib/api'

export type CoopRole = 'manager' | 'member'
export type District = { id: number; name: string; province: string; province_id: number }

export type Cooperative = {
  id: number
  name: string
  description: string
  district: District
  my_status: 'pending' | 'active' | null
}
export type MyMembership = {
  cooperative_id: number
  name: string
  district: string
  role: CoopRole
  status: 'pending' | 'active' | 'rejected'
  suspended: boolean
  /** Null unless I manage this cooperative. */
  pending_requests: number | null
}
export type MyCooperatives = {
  memberships: MyMembership[]
  applications: {
    id: number
    name: string
    status: 'pending' | 'rejected'
    decision_note: string
    created_at: string
  }[]
}
export type Centre = {
  id: number
  name: string
  district: number
  district_detail: District
  address: string
}
export type Announcement = {
  id: number
  title: string
  body: string
  created_at: string
  updated_at: string
}
export type CooperativeDetail = {
  id: number
  name: string
  description: string
  district: District
  address: string
  centres: Centre[]
  my_role: CoopRole
}
export type CoopProfile = {
  id: number
  name: string
  description: string
  district: number
  district_detail: District
  address: string
  registration_number: string
}
export type CoopOverview = {
  cooperative: CoopProfile
  members: number
  managers: number
  pending_requests: number
  centres: number
  announcements: number
}
/** Everything a manager may see of a person: name, phone and district. */
export type CoopMember = {
  id: number
  name: string
  phone_number: string
  district: string
  role: CoopRole
  status: 'pending' | 'active'
  requested_at: string
  is_me: boolean
}

const coopKey = ['cooperatives'] as const
const root = (id: number) => `/cooperatives/${id}`

/** My cooperatives and applications; also gives the manager's menu its counter. */
export function useMyCooperatives(enabled = true) {
  return useQuery({
    queryKey: [...coopKey, 'mine'],
    queryFn: () => api.get<MyCooperatives>('/cooperatives/mine/'),
    enabled,
    refetchInterval: 60_000,
  })
}

/** Cooperatives whose portal I can open. */
export const managedBy = (mine: MyCooperatives | undefined) =>
  (mine?.memberships ?? []).filter(
    (m) => m.role === 'manager' && m.status === 'active' && !m.suspended,
  )

export function useCooperatives(filters: { district: number | null; q: string; page: number }) {
  const query = toQuery(filters)
  return useQuery({
    queryKey: [...coopKey, 'search', query],
    queryFn: () => api.get<Paginated<Cooperative>>(`/cooperatives/${query}`),
    placeholderData: (previous) => previous,
  })
}

export function useCooperative(id: number) {
  return useQuery({
    queryKey: [...coopKey, id, 'detail'],
    queryFn: () => api.get<CooperativeDetail>(`${root(id)}/`),
  })
}

export function useAnnouncements(id: number, page: number) {
  return useQuery({
    queryKey: [...coopKey, id, 'announcements', page],
    queryFn: () => api.get<Paginated<Announcement>>(`${root(id)}/announcements/?page=${page}`),
    placeholderData: (previous) => previous,
  })
}

/** Every change refreshes all cooperative data; `portals` also refreshes my list of portals. */
function useCoopMutation<TInput, TResult>(
  fn: (input: TInput) => Promise<TResult>,
  { portals = false } = {},
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: coopKey })
      if (portals) void queryClient.invalidateQueries({ queryKey: meKey })
    },
  })
}

export type ApplicationInput = {
  name: string
  description: string
  district: number | null
  address: string
  registration_number: string
}
export const useApply = () =>
  useCoopMutation((input: ApplicationInput) => api.post('/cooperatives/', input))
export const useJoin = (id: number) =>
  useCoopMutation((district: number) => api.post(`${root(id)}/join/`, { district }))
export const useLeave = () =>
  useCoopMutation((id: number) => api.post(`${root(id)}/leave/`), { portals: true })

// --- Managers -----------------------------------------------------------------------------------
export function useCoopOverview(id: number) {
  return useQuery({
    queryKey: [...coopKey, id, 'manage'],
    queryFn: () => api.get<CoopOverview>(`${root(id)}/manage/`),
  })
}
export const useSaveProfile = (id: number) =>
  useCoopMutation((input: Pick<ApplicationInput, 'description' | 'district' | 'address'>) =>
    api.patch(`${root(id)}/manage/`, input),
  )

export function useCoopMembers(
  id: number,
  filters: { status: 'pending' | 'active'; q: string; page: number },
) {
  const query = toQuery(filters)
  return useQuery({
    queryKey: [...coopKey, id, 'members', query],
    queryFn: () => api.get<Paginated<CoopMember>>(`${root(id)}/manage/members/${query}`),
    placeholderData: (previous) => previous,
  })
}
export const useDecideRequest = (id: number) =>
  useCoopMutation(({ member, decision }: { member: number; decision: 'approve' | 'reject' }) =>
    api.post(`${root(id)}/manage/members/${member}/decision/`, { decision }),
  )
export const useChangeRole = (id: number) =>
  useCoopMutation(
    ({ member, role }: { member: number; role: CoopRole }) =>
      api.patch(`${root(id)}/manage/members/${member}/`, { role }),
    { portals: true },
  )
export const useRemoveCoopMember = (id: number) =>
  useCoopMutation((member: number) => api.delete(`${root(id)}/manage/members/${member}/`), {
    portals: true,
  })

export function useCentres(id: number, page: number) {
  return useQuery({
    queryKey: [...coopKey, id, 'centres', page],
    queryFn: () => api.get<Paginated<Centre>>(`${root(id)}/manage/centres/?page=${page}`),
    placeholderData: (previous) => previous,
  })
}
type Saved = { id?: number }
export const useSaveCentre = (id: number) =>
  useCoopMutation(
    ({ id: row, ...input }: Saved & { name: string; district: number | null; address: string }) =>
      row
        ? api.patch(`${root(id)}/manage/centres/${row}/`, input)
        : api.post(`${root(id)}/manage/centres/`, input),
  )
export const useDeleteCentre = (id: number) =>
  useCoopMutation((row: number) => api.delete(`${root(id)}/manage/centres/${row}/`))
export const useSaveAnnouncement = (id: number) =>
  useCoopMutation(({ id: row, ...input }: Saved & { title: string; body: string }) =>
    row
      ? api.patch(`${root(id)}/manage/announcements/${row}/`, input)
      : api.post(`${root(id)}/manage/announcements/`, input),
  )
export const useDeleteAnnouncement = (id: number) =>
  useCoopMutation((row: number) => api.delete(`${root(id)}/manage/announcements/${row}/`))
