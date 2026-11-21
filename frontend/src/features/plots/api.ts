import { useQuery } from '@tanstack/react-query'

import { recordKeys, useRecordMutation } from '@/features/farms/records'
import { api, type Paginated } from '@/lib/api'

export type AreaUnit = 'hectare' | 'are' | 'square_metre'
export const AREA_UNITS: AreaUnit[] = ['hectare', 'are', 'square_metre']

export type Plot = {
  id: number
  name: string
  area_value: string
  area_unit: AreaUnit
  area_hectares: string
  notes: string
  created_at: string
  updated_at: string
}

export type PlotInput = Pick<Plot, 'name' | 'area_value' | 'area_unit' | 'notes'>

export function usePlots(farmId: number) {
  return useQuery({
    queryKey: recordKeys.plots(farmId),
    queryFn: () => api.get<Paginated<Plot>>(`/farms/${farmId}/plots/?page_size=100`),
  })
}

export function usePlot(farmId: number, id: number) {
  return useQuery({
    queryKey: recordKeys.plot(farmId, id),
    queryFn: () => api.get<Plot>(`/farms/${farmId}/plots/${id}/`),
    enabled: Number.isInteger(id) && id > 0,
  })
}

export function useCreatePlot(farmId: number) {
  return useRecordMutation(farmId, (input: PlotInput) =>
    api.post<Plot>(`/farms/${farmId}/plots/`, input),
  )
}

export function useUpdatePlot(farmId: number, id: number) {
  return useRecordMutation(farmId, (input: Partial<PlotInput>) =>
    api.patch<Plot>(`/farms/${farmId}/plots/${id}/`, input),
  )
}

export function useArchivePlot(farmId: number) {
  return useRecordMutation(farmId, (id: number) => api.delete(`/farms/${farmId}/plots/${id}/`))
}
