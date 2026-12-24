import { useMutation, useQueryClient } from '@tanstack/react-query'

/**
 * Query keys for a farm's records (plots, activities, finance, dashboard). Every record mutation
 * invalidates the whole farm prefix, so derived figures such as dashboard totals are refetched
 * from the API rather than recomputed in the browser.
 */
export const recordKeys = {
  farm: (farmId: number) => ['farm-records', farmId] as const,
  dashboard: (farmId: number) => [...recordKeys.farm(farmId), 'dashboard'] as const,
  plots: (farmId: number) => [...recordKeys.farm(farmId), 'plots'] as const,
  plot: (farmId: number, id: number) => [...recordKeys.plots(farmId), id] as const,
  activities: (farmId: number, query = '') =>
    [...recordKeys.farm(farmId), 'activities', query] as const,
  activity: (farmId: number, id: number) => [...recordKeys.farm(farmId), 'activity', id] as const,
  transactions: (farmId: number, query = '') =>
    [...recordKeys.farm(farmId), 'transactions', query] as const,
  transaction: (farmId: number, id: number) =>
    [...recordKeys.farm(farmId), 'transaction', id] as const,
  summary: (farmId: number, query = '') => [...recordKeys.farm(farmId), 'summary', query] as const,
  cropTypes: (farmId: number) => [...recordKeys.farm(farmId), 'crop-types'] as const,
  cycles: (farmId: number, query = '') => [...recordKeys.farm(farmId), 'cycles', query] as const,
  cycle: (farmId: number, id: number) => [...recordKeys.farm(farmId), 'cycle', id] as const,
  cycleRecords: (farmId: number, id: number, kind: 'inputs' | 'harvests') =>
    [...recordKeys.farm(farmId), 'cycle', id, kind] as const,
  cropSummary: (farmId: number, query = '') =>
    [...recordKeys.farm(farmId), 'crop-summary', query] as const,
  species: (farmId: number) => [...recordKeys.farm(farmId), 'species'] as const,
  animals: (farmId: number, query = '') => [...recordKeys.farm(farmId), 'animals', query] as const,
  animal: (farmId: number, id: number) => [...recordKeys.farm(farmId), 'animal', id] as const,
  batches: (farmId: number, query = '') => [...recordKeys.farm(farmId), 'batches', query] as const,
  batch: (farmId: number, id: number) => [...recordKeys.farm(farmId), 'batch', id] as const,
  movements: (farmId: number, kind: 'animals' | 'batches', id: number) =>
    [...recordKeys.farm(farmId), 'movements', kind, id] as const,
  livestockSummary: (farmId: number) => [...recordKeys.farm(farmId), 'livestock-summary'] as const,
  care: (farmId: number, kind: string, query = '') =>
    [...recordKeys.farm(farmId), 'care', kind, query] as const,
  reminders: (farmId: number, days: number) =>
    [...recordKeys.farm(farmId), 'reminders', days] as const,
  careSummary: (farmId: number, query = '') =>
    [...recordKeys.farm(farmId), 'care-summary', query] as const,
}

/** Finance of all my farms together; any farm record can change it. */
export const myFinanceKey = ['my-finance'] as const

export function useRecordMutation<TInput, TResult>(
  farmId: number,
  fn: (input: TInput) => Promise<TResult>,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: myFinanceKey })
      return queryClient.invalidateQueries({ queryKey: recordKeys.farm(farmId) })
    },
  })
}

/** Build a query string from defined, non-empty values (stable order for cache keys). */
export function toQuery(params: Record<string, string | number | null | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value))
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}

export type UserRef = { id: number; full_name: string }
export type PlotRef = { id: number; name: string; archived: boolean }
export type CycleRef = { id: number; label: string }
