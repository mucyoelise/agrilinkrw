import { useQuery } from '@tanstack/react-query'
import type { TFunction } from 'i18next'

import { recordKeys, toQuery, useRecordMutation, type UserRef } from '@/features/farms/records'
import { api, type Paginated } from '@/lib/api'

export type TargetRef = { kind: 'animal' | 'batch'; id: number; label: string }
export type CareTarget = { kind: 'animal' | 'batch'; id: number }

type CareBase = {
  id: number
  animal: { id: number; tag: string; name: string } | null
  batch?: { id: number; name: string } | null
  target: TargetRef
  date: string
  notes: string
  created_by: UserRef | null
  created_at: string
}

export const HEALTH_KINDS = [
  'vaccination',
  'deworming',
  'treatment',
  'illness',
  'injury',
  'checkup',
  'other',
] as const
export type HealthKind = (typeof HEALTH_KINDS)[number]

export type HealthRecord = CareBase & {
  kind: HealthKind
  title: string
  given_by: string
  next_due_date: string | null
  reminder_open: boolean
  /** Owners/managers only. */
  cost_rwf?: string | null
}

export const FEED_UNITS = ['kg', 'bag', 'litre', 'bale', 'bundle'] as const
export type FeedUnit = (typeof FEED_UNITS)[number]

export type FeedingRecord = CareBase & {
  feed: string
  quantity: string
  unit: FeedUnit
  cost_rwf?: string | null
}

export const PRODUCTS = ['milk', 'eggs', 'meat', 'manure', 'other'] as const
export type Product = (typeof PRODUCTS)[number]
export const PRODUCT_UNITS = ['litre', 'egg', 'tray', 'kg'] as const
export type ProductUnit = (typeof PRODUCT_UNITS)[number]
/** Units the API accepts for each product (matches the server rule). */
export const UNITS_FOR_PRODUCT: Record<Product, readonly ProductUnit[]> = {
  milk: ['litre'],
  eggs: ['egg', 'tray'],
  meat: ['kg'],
  manure: ['kg'],
  other: PRODUCT_UNITS,
}

export type ProductionRecord = CareBase & { product: Product; quantity: string; unit: ProductUnit }

export const BREEDING_METHODS = ['natural', 'ai'] as const
export const BREEDING_OUTCOMES = ['pending', 'born', 'not_pregnant', 'lost'] as const
export type BreedingOutcome = (typeof BREEDING_OUTCOMES)[number]

export type BreedingRecord = Omit<CareBase, 'batch'> & {
  method: (typeof BREEDING_METHODS)[number]
  sire: { id: number; tag: string; name: string } | null
  sire_details: string
  expected_birth_date: string | null
  outcome: BreedingOutcome
  outcome_date: string | null
  offspring_count: number | null
}

export type CareKind = 'health' | 'feeding' | 'production' | 'breeding'
const PATHS: Record<CareKind, string> = {
  health: 'health-records',
  feeding: 'feeding-records',
  production: 'production-records',
  breeding: 'breeding-records',
}
export type CareRecordOf = {
  health: HealthRecord
  feeding: FeedingRecord
  production: ProductionRecord
  breeding: BreedingRecord
}

function targetQuery(target?: CareTarget) {
  if (!target) return {}
  return target.kind === 'animal' ? { animal: target.id } : { batch: target.id }
}

export function useCareRecords<K extends CareKind>(farmId: number, kind: K, target?: CareTarget) {
  const query = toQuery({ ...targetQuery(target), page_size: 100 })
  return useQuery({
    queryKey: recordKeys.care(farmId, kind, query),
    queryFn: () => api.get<Paginated<CareRecordOf[K]>>(`/farms/${farmId}/${PATHS[kind]}/${query}`),
  })
}

export function useSaveCare<K extends CareKind>(farmId: number, kind: K) {
  return useRecordMutation(farmId, ({ id, ...input }: Record<string, unknown> & { id?: number }) =>
    id
      ? api.patch<CareRecordOf[K]>(`/farms/${farmId}/${PATHS[kind]}/${id}/`, input)
      : api.post<CareRecordOf[K]>(`/farms/${farmId}/${PATHS[kind]}/`, input),
  )
}

export function useDeleteCare(farmId: number, kind: CareKind) {
  return useRecordMutation(farmId, (id: number) =>
    api.delete(`/farms/${farmId}/${PATHS[kind]}/${id}/`),
  )
}

export type Reminder = {
  type: 'health' | 'birth'
  record_id: number
  due_date: string
  kind: string
  title: string
  target: TargetRef
  overdue: boolean
}

export function useReminders(farmId: number, days = 30) {
  return useQuery({
    queryKey: recordKeys.reminders(farmId, days),
    queryFn: () => api.get<Reminder[]>(`/farms/${farmId}/care-reminders/?days=${days}`),
  })
}

export function useResolveReminder(farmId: number) {
  return useRecordMutation(farmId, (reminder: Pick<Reminder, 'type' | 'record_id'>) =>
    api.post(
      `/farms/${farmId}/${reminder.type === 'health' ? 'health-records' : 'breeding-records'}/${reminder.record_id}/resolve-reminder/`,
    ),
  )
}

export type QuantityRow = { unit: string; quantity: string }

export type CareSummary = {
  date_from: string
  date_to: string
  production: (QuantityRow & { product: Product })[]
  feed: (QuantityRow & { feed: string })[]
  health_events: number
  /** Null for workers. */
  costs: { currency: 'RWF'; feed: string; health: string; total: string } | null
}

export function useCareSummary(farmId: number, target?: CareTarget) {
  const query = toQuery({ ...targetQuery(target) })
  return useQuery({
    queryKey: recordKeys.careSummary(farmId, query),
    queryFn: () => api.get<CareSummary>(`/farms/${farmId}/care-summary/${query}`),
  })
}

export function reminderPath(farmId: number, target: TargetRef): string {
  return `/farms/${farmId}/livestock/${target.kind === 'animal' ? 'animals' : 'batches'}/${target.id}`
}

export function reminderTitle(item: Reminder, t: TFunction): string {
  return item.type === 'birth'
    ? t('care.reminders.expectedBirth')
    : `${t(`healthKinds.${item.kind}`)}: ${item.title}`
}
