import { useQuery } from '@tanstack/react-query'

import { recordKeys, toQuery, useRecordMutation, type UserRef } from '@/features/farms/records'
import { serverName } from '@/i18n/serverNames'
import { api, type Paginated } from '@/lib/api'

export type Tracking = 'individual' | 'batch'
export type Species = { id: number; name: string; default_tracking: Tracking; custom: boolean }

export const SEXES = ['female', 'male', 'unknown'] as const
export type Sex = (typeof SEXES)[number]

export const ANIMAL_STATUSES = ['active', 'sold', 'dead', 'slaughtered', 'transferred'] as const
export type AnimalStatus = (typeof ANIMAL_STATUSES)[number]

export const ARRIVAL_TYPES = ['purchase', 'birth', 'transfer_in'] as const
export const DEPARTURE_TYPES = ['sale', 'death', 'slaughter', 'transfer_out'] as const
export const MOVEMENT_TYPES = [...ARRIVAL_TYPES, ...DEPARTURE_TYPES, 'correction'] as const
export type MovementType = (typeof MOVEMENT_TYPES)[number]
export type ArrivalType = (typeof ARRIVAL_TYPES)[number]
export const PRICED_TYPES: readonly MovementType[] = ['purchase', 'sale']
/** Movement types workers may record (DEC-27). */
export const WORKER_TYPES: readonly MovementType[] = ['birth', 'death']

export type Movement = {
  id: number
  movement_type: MovementType
  date: string
  count: number
  count_change: number
  notes: string
  /** Present only for owners/managers. */
  price_rwf?: string | null
  created_by: UserRef | null
  created_at: string
}

export type AnimalRef = { id: number; tag: string; name: string }

export type Animal = {
  id: number
  species: Species
  tag: string
  name: string
  breed: string
  sex: Sex
  birth_date: string | null
  birth_date_estimated: boolean
  mother: AnimalRef | null
  status: AnimalStatus
  notes: string
  arrival: Movement | null
  departure: Movement | null
  created_at: string
  updated_at: string
}

export type AnimalInput = {
  species: number
  tag: string
  name: string
  breed: string
  sex: Sex
  birth_date: string | null
  birth_date_estimated: boolean
  mother: number | null
  notes: string
  origin?: ArrivalType
  arrived_on?: string
  price_rwf?: string | null
}

export type Batch = {
  id: number
  species: Species
  name: string
  purpose: string
  started_on: string
  notes: string
  current_count: number
  movement_count: number
  created_at: string
  updated_at: string
}

export type BatchInput = {
  species: number
  name: string
  purpose: string
  started_on: string
  notes: string
  origin?: ArrivalType
  initial_count?: number
  price_rwf?: string | null
}

export type MovementInput = {
  movement_type: MovementType
  date: string
  count?: number
  direction?: 'increase' | 'decrease'
  price_rwf?: string | null
  notes: string
}

export type LivestockSummary = {
  by_species: {
    species: { id: number; name: string }
    animals: number
    in_batches: number
    total: number
  }[]
  head_count: number
  animals: number
  active_batches: number
  last_30_days: Partial<Record<MovementType, number>>
}

export function useSpecies(farmId: number) {
  return useQuery({
    queryKey: recordKeys.species(farmId),
    queryFn: () => api.get<Species[]>(`/farms/${farmId}/species/`),
    staleTime: 5 * 60_000,
  })
}

export function useCreateSpecies(farmId: number) {
  return useRecordMutation(farmId, (input: { name: string; default_tracking: Tracking }) =>
    api.post<Species>(`/farms/${farmId}/species/`, input),
  )
}

export function useLivestockSummary(farmId: number) {
  return useQuery({
    queryKey: recordKeys.livestockSummary(farmId),
    queryFn: () => api.get<LivestockSummary>(`/farms/${farmId}/livestock-summary/`),
  })
}

export type AnimalFilters = {
  status?: AnimalStatus | 'all'
  species?: number
  sex?: Sex
  q?: string
  page?: number
  page_size?: number
}

export function useAnimals(farmId: number, filters: AnimalFilters = {}) {
  const query = toQuery({ ...filters })
  return useQuery({
    queryKey: recordKeys.animals(farmId, query),
    queryFn: () => api.get<Paginated<Animal>>(`/farms/${farmId}/animals/${query}`),
    placeholderData: (previous) => previous,
  })
}

export function useAnimal(farmId: number, id: number) {
  return useQuery({
    queryKey: recordKeys.animal(farmId, id),
    queryFn: () => api.get<Animal>(`/farms/${farmId}/animals/${id}/`),
    enabled: Number.isInteger(id) && id > 0,
  })
}

export function useSaveAnimal(farmId: number) {
  return useRecordMutation(farmId, ({ id, ...input }: Partial<AnimalInput> & { id?: number }) =>
    id
      ? api.patch<Animal>(`/farms/${farmId}/animals/${id}/`, input)
      : api.post<Animal>(`/farms/${farmId}/animals/`, input),
  )
}

export function useDeleteAnimal(farmId: number) {
  return useRecordMutation(farmId, (id: number) => api.delete(`/farms/${farmId}/animals/${id}/`))
}

export function useBatches(farmId: number, filters: { active?: boolean; page?: number } = {}) {
  const query = toQuery({ active: filters.active ? 'true' : undefined, page: filters.page })
  return useQuery({
    queryKey: recordKeys.batches(farmId, query),
    queryFn: () => api.get<Paginated<Batch>>(`/farms/${farmId}/batches/${query}`),
    placeholderData: (previous) => previous,
  })
}

export function useBatch(farmId: number, id: number) {
  return useQuery({
    queryKey: recordKeys.batch(farmId, id),
    queryFn: () => api.get<Batch>(`/farms/${farmId}/batches/${id}/`),
    enabled: Number.isInteger(id) && id > 0,
  })
}

export function useSaveBatch(farmId: number) {
  return useRecordMutation(farmId, ({ id, ...input }: Partial<BatchInput> & { id?: number }) =>
    id
      ? api.patch<Batch>(`/farms/${farmId}/batches/${id}/`, input)
      : api.post<Batch>(`/farms/${farmId}/batches/`, input),
  )
}

export function useDeleteBatch(farmId: number) {
  return useRecordMutation(farmId, (id: number) => api.delete(`/farms/${farmId}/batches/${id}/`))
}

type Target = { kind: 'animals' | 'batches'; id: number }

export function useMovements(farmId: number, target: Target) {
  return useQuery({
    queryKey: recordKeys.movements(farmId, target.kind, target.id),
    queryFn: () =>
      api.get<Paginated<Movement>>(
        `/farms/${farmId}/${target.kind}/${target.id}/movements/?page_size=100`,
      ),
  })
}

export function useRecordMovement(farmId: number, target: Target) {
  return useRecordMutation(farmId, (input: MovementInput) =>
    api.post<Movement>(`/farms/${farmId}/${target.kind}/${target.id}/movements/`, input),
  )
}

export function useDeleteMovement(farmId: number, target: Target) {
  return useRecordMutation(farmId, (id: number) =>
    api.delete(`/farms/${farmId}/${target.kind}/${target.id}/movements/${id}/`),
  )
}

/** "Cattle #015 (Gatare)" */
export function animalTitle(animal: Pick<Animal, 'species' | 'tag' | 'name'>): string {
  const base = `${serverName(animal.species.name)} #${animal.tag}`
  return animal.name ? `${base} (${animal.name})` : base
}

/** Age from a birth date to today, as whole years/months (display only). */
export function ageParts(birth: string, today: string): { years: number; months: number } | null {
  const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birth)
  const t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today)
  if (!b || !t) return null
  let months = (Number(t[1]) - Number(b[1])) * 12 + (Number(t[2]) - Number(b[2]))
  if (Number(t[3]) < Number(b[3])) months -= 1
  if (months < 0) return null
  return { years: Math.floor(months / 12), months: months % 12 }
}
