import { useQuery } from '@tanstack/react-query'

import {
  recordKeys,
  toQuery,
  useRecordMutation,
  type PlotRef,
  type UserRef,
} from '@/features/farms/records'
import { serverName } from '@/i18n/serverNames'
import { api, type Paginated } from '@/lib/api'

export const CROP_CATEGORIES = [
  'cereal',
  'legume',
  'root_tuber',
  'fruit',
  'vegetable',
  'cash_crop',
  'fodder',
  'other',
] as const
export type CropCategory = (typeof CROP_CATEGORIES)[number]

export type CropType = { id: number; name: string; category: CropCategory; custom: boolean }

export const SEASONS = ['A', 'B', 'C'] as const
export type Season = (typeof SEASONS)[number]

export const CYCLE_STATUSES = ['planned', 'growing', 'harvested', 'failed'] as const
export type CycleStatus = (typeof CYCLE_STATUSES)[number]

export type CycleFinance = {
  currency: 'RWF'
  recorded_cost: string
  recorded_income: string
  profit: string
  entry_count: number
}

export type QuantityTotal = { unit: string; quantity: string }

export type PlantingCycle = {
  id: number
  crop_type: CropType
  variety: string
  plot: PlotRef
  season_year: number | null
  season: Season | ''
  season_label: string
  planting_date: string
  expected_harvest_date: string | null
  ended_on: string | null
  status: CycleStatus
  notes: string
  input_count: number
  harvest_count: number
  harvest_totals: QuantityTotal[]
  /** Null for members who may not see finances (workers). */
  finance: CycleFinance | null
  created_at: string
  updated_at: string
}

export type CycleInput = {
  crop_type: number
  variety: string
  plot: number
  season_year: number | null
  season: Season | ''
  planting_date: string
  expected_harvest_date: string | null
  ended_on: string | null
  status: CycleStatus
  notes: string
}

export const INPUT_TYPES = [
  'seed',
  'fertilizer',
  'manure',
  'pesticide',
  'herbicide',
  'other',
] as const
export type InputType = (typeof INPUT_TYPES)[number]
export const INPUT_UNITS = ['kg', 'g', 'litre', 'ml', 'bag', 'sachet', 'piece'] as const
export type InputUnit = (typeof INPUT_UNITS)[number]

export type CropInput = {
  id: number
  date: string
  input_type: InputType
  product_name: string
  quantity: string
  unit: InputUnit
  /** Present only for owners/managers; null when no cost was recorded. */
  cost_rwf?: string | null
  notes: string
  created_by: UserRef | null
  created_at: string
}

export type CropInputPayload = {
  date: string
  input_type: InputType
  product_name: string
  quantity: string
  unit: InputUnit
  notes: string
  cost_rwf?: string | null
}

export const HARVEST_UNITS = ['kg', 'tonne', 'bag', 'crate', 'bunch', 'piece'] as const
export type HarvestUnit = (typeof HARVEST_UNITS)[number]

export type Harvest = {
  id: number
  date: string
  quantity: string
  unit: HarvestUnit
  notes: string
  created_by: UserRef | null
  created_at: string
}

export type HarvestPayload = Pick<Harvest, 'date' | 'quantity' | 'unit' | 'notes'>

export type CropSummary = {
  season_year: number | null
  season: Season | ''
  totals: CycleFinance & { cycle_count: number }
  harvest_by_crop: { crop: string; unit: string; quantity: string }[]
  cycles: PlantingCycle[]
  seasons: string[]
}

export function useCropTypes(farmId: number) {
  return useQuery({
    queryKey: recordKeys.cropTypes(farmId),
    queryFn: () => api.get<CropType[]>(`/farms/${farmId}/crop-types/`),
    staleTime: 5 * 60_000,
  })
}

export function useCreateCropType(farmId: number) {
  return useRecordMutation(farmId, (input: { name: string; category: CropCategory }) =>
    api.post<CropType>(`/farms/${farmId}/crop-types/`, input),
  )
}

export function useDeleteCropType(farmId: number) {
  return useRecordMutation(farmId, (id: number) => api.delete(`/farms/${farmId}/crop-types/${id}/`))
}

export type CycleFilters = {
  status?: CycleStatus
  season_year?: number
  season?: Season
  page?: number
  page_size?: number
}

export function useCycles(farmId: number, filters: CycleFilters = {}) {
  const query = toQuery({ ...filters })
  return useQuery({
    queryKey: recordKeys.cycles(farmId, query),
    queryFn: () => api.get<Paginated<PlantingCycle>>(`/farms/${farmId}/planting-cycles/${query}`),
    placeholderData: (previous) => previous,
  })
}

export function useCycle(farmId: number, id: number) {
  return useQuery({
    queryKey: recordKeys.cycle(farmId, id),
    queryFn: () => api.get<PlantingCycle>(`/farms/${farmId}/planting-cycles/${id}/`),
    enabled: Number.isInteger(id) && id > 0,
  })
}

export function useCreateCycle(farmId: number) {
  return useRecordMutation(farmId, (input: CycleInput) =>
    api.post<PlantingCycle>(`/farms/${farmId}/planting-cycles/`, input),
  )
}

export function useUpdateCycle(farmId: number, id: number) {
  return useRecordMutation(farmId, (input: Partial<CycleInput>) =>
    api.patch<PlantingCycle>(`/farms/${farmId}/planting-cycles/${id}/`, input),
  )
}

export function useDeleteCycle(farmId: number) {
  return useRecordMutation(farmId, (id: number) =>
    api.delete(`/farms/${farmId}/planting-cycles/${id}/`),
  )
}

const cyclePath = (farmId: number, cycleId: number) => `/farms/${farmId}/planting-cycles/${cycleId}`

export function useCycleInputs(farmId: number, cycleId: number) {
  return useQuery({
    queryKey: recordKeys.cycleRecords(farmId, cycleId, 'inputs'),
    queryFn: () =>
      api.get<Paginated<CropInput>>(`${cyclePath(farmId, cycleId)}/inputs/?page_size=100`),
  })
}

export function useSaveInput(farmId: number, cycleId: number) {
  return useRecordMutation(
    farmId,
    ({ id, ...input }: Partial<CropInputPayload> & { id?: number }) =>
      id
        ? api.patch<CropInput>(`${cyclePath(farmId, cycleId)}/inputs/${id}/`, input)
        : api.post<CropInput>(`${cyclePath(farmId, cycleId)}/inputs/`, input),
  )
}

export function useDeleteInput(farmId: number, cycleId: number) {
  return useRecordMutation(farmId, (id: number) =>
    api.delete(`${cyclePath(farmId, cycleId)}/inputs/${id}/`),
  )
}

export function useCycleHarvests(farmId: number, cycleId: number) {
  return useQuery({
    queryKey: recordKeys.cycleRecords(farmId, cycleId, 'harvests'),
    queryFn: () =>
      api.get<Paginated<Harvest>>(`${cyclePath(farmId, cycleId)}/harvests/?page_size=100`),
  })
}

export function useSaveHarvest(farmId: number, cycleId: number) {
  return useRecordMutation(farmId, ({ id, ...input }: Partial<HarvestPayload> & { id?: number }) =>
    id
      ? api.patch<Harvest>(`${cyclePath(farmId, cycleId)}/harvests/${id}/`, input)
      : api.post<Harvest>(`${cyclePath(farmId, cycleId)}/harvests/`, input),
  )
}

export function useDeleteHarvest(farmId: number, cycleId: number) {
  return useRecordMutation(farmId, (id: number) =>
    api.delete(`${cyclePath(farmId, cycleId)}/harvests/${id}/`),
  )
}

export function useCropSummary(farmId: number, seasonLabel: string) {
  const match = /^(\d{4})([ABC])$/.exec(seasonLabel)
  const query = match ? toQuery({ season_year: match[1], season: match[2] }) : ''
  return useQuery({
    queryKey: recordKeys.cropSummary(farmId, query),
    queryFn: () => api.get<CropSummary>(`/farms/${farmId}/crop-summary/${query}`),
    placeholderData: (previous) => previous,
  })
}

/** "Maize (ZM 607)" */
export function cycleTitle(cycle: Pick<PlantingCycle, 'crop_type' | 'variety'>): string {
  const crop = serverName(cycle.crop_type.name)
  return cycle.variety ? `${crop} (${cycle.variety})` : crop
}

/** A positive decimal with at most `decimals` places (matches the API's validation). */
export function isPositiveDecimal(value: string, decimals = 3): boolean {
  const pattern = new RegExp(`^\\d{1,9}(\\.\\d{1,${decimals}})?$`)
  return pattern.test(value.trim()) && Number(value) > 0
}
