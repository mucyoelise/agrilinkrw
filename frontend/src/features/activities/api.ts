import { useQuery } from '@tanstack/react-query'

import {
  recordKeys,
  toQuery,
  useRecordMutation,
  type PlotRef,
  type UserRef,
} from '@/features/farms/records'
import { api, type Paginated } from '@/lib/api'

export type ActivityCategory =
  | 'land_preparation'
  | 'planting'
  | 'fertilizing'
  | 'crop_protection'
  | 'weeding'
  | 'irrigation'
  | 'harvesting'
  | 'animal_care'
  | 'maintenance'
  | 'other'

export const ACTIVITY_CATEGORIES: ActivityCategory[] = [
  'land_preparation',
  'planting',
  'fertilizing',
  'crop_protection',
  'weeding',
  'irrigation',
  'harvesting',
  'animal_care',
  'maintenance',
  'other',
]

export type ActivityStatus = 'planned' | 'done'

export type Activity = {
  id: number
  title: string
  category: ActivityCategory
  date: string
  status: ActivityStatus
  plot: PlotRef | null
  details: string
  completed_at: string | null
  created_by: UserRef | null
  created_at: string
  updated_at: string
}

export type ActivityInput = {
  title: string
  category: ActivityCategory
  date: string
  status: ActivityStatus
  plot: number | null
  details: string
}

export type ActivityFilters = {
  status?: ActivityStatus
  plot?: number
  ordering?: 'date' | '-date'
  date_from?: string
  date_to?: string
  page?: number
}

export function useActivities(farmId: number, filters: ActivityFilters) {
  const query = toQuery({ ...filters })
  return useQuery({
    queryKey: recordKeys.activities(farmId, query),
    queryFn: () => api.get<Paginated<Activity>>(`/farms/${farmId}/activities/${query}`),
    placeholderData: (previous) => previous,
  })
}

export function useActivity(farmId: number, id: number) {
  return useQuery({
    queryKey: recordKeys.activity(farmId, id),
    queryFn: () => api.get<Activity>(`/farms/${farmId}/activities/${id}/`),
    enabled: Number.isInteger(id) && id > 0,
  })
}

export function useCreateActivity(farmId: number) {
  return useRecordMutation(farmId, (input: ActivityInput) =>
    api.post<Activity>(`/farms/${farmId}/activities/`, input),
  )
}

export function useUpdateActivity(farmId: number) {
  return useRecordMutation(farmId, ({ id, ...input }: Partial<ActivityInput> & { id: number }) =>
    api.patch<Activity>(`/farms/${farmId}/activities/${id}/`, input),
  )
}

export function useDeleteActivity(farmId: number) {
  return useRecordMutation(farmId, (id: number) => api.delete(`/farms/${farmId}/activities/${id}/`))
}

/** Mirrors the API rule (DEC-21) to hide actions; the API enforces it. */
export function canEditActivity(
  role: 'owner' | 'manager' | 'worker',
  activity: Activity,
  userId: number | undefined,
): boolean {
  return role !== 'worker' || (userId !== undefined && activity.created_by?.id === userId)
}
