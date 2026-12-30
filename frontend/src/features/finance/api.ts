import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  myFinanceKey,
  recordKeys,
  toQuery,
  useRecordMutation,
  type CycleRef,
  type PlotRef,
  type UserRef,
} from '@/features/farms/records'
import { api, type Paginated } from '@/lib/api'

export type TransactionKind = 'income' | 'expense'

export const CATEGORIES_BY_KIND = {
  income: ['crop_sale', 'livestock_sale', 'animal_product_sale', 'service_income', 'other_income'],
  expense: [
    'seeds',
    'fertilizer',
    'pesticides',
    'livestock_purchase',
    'feed',
    'veterinary',
    'labour',
    'equipment',
    'transport',
    'land_rent',
    'utilities',
    'other_expense',
  ],
} as const

export type TransactionCategory =
  (typeof CATEGORIES_BY_KIND.income)[number] | (typeof CATEGORIES_BY_KIND.expense)[number]

export type Transaction = {
  id: number
  kind: TransactionKind
  category: TransactionCategory
  /** Decimal string in RWF, e.g. "15000.00". */
  amount_rwf: string
  date: string
  description: string
  plot: PlotRef | null
  planting_cycle: CycleRef | null
  /** `manual` entries are edited in Finance; others only through the record that posted them. */
  source: 'manual' | 'crop_input' | 'livestock' | 'marketplace' | 'transport'
  /** The record that posted this entry; null for entries made in Finance. */
  origin: {
    kind: 'planting_cycle' | 'animal' | 'batch' | 'marketplace_order' | 'transport_request'
    id: number
    label: string
  } | null
  created_by: UserRef | null
  created_at: string
  updated_at: string
}

export type TransactionInput = {
  kind: TransactionKind
  category: TransactionCategory
  amount_rwf: string
  date: string
  description: string
  plot: number | null
  planting_cycle?: number | null
}

export type FinancialSummary = {
  currency: 'RWF'
  date_from: string | null
  date_to: string | null
  income: string
  expense: string
  net: string
  transaction_count: number
  by_category: {
    kind: TransactionKind
    category: TransactionCategory
    total: string
    count: number
  }[]
}

export type DateRange = { date_from?: string; date_to?: string }

export function useTransactions(
  farmId: number,
  filters: DateRange & { kind?: TransactionKind; page?: number },
) {
  const query = toQuery({ ...filters })
  return useQuery({
    queryKey: recordKeys.transactions(farmId, query),
    queryFn: () => api.get<Paginated<Transaction>>(`/farms/${farmId}/transactions/${query}`),
    placeholderData: (previous) => previous,
  })
}

export function useTransaction(farmId: number, id: number) {
  return useQuery({
    queryKey: recordKeys.transaction(farmId, id),
    queryFn: () => api.get<Transaction>(`/farms/${farmId}/transactions/${id}/`),
    enabled: Number.isInteger(id) && id > 0,
  })
}

export function useFinancialSummary(farmId: number, range: DateRange) {
  const query = toQuery({ ...range })
  return useQuery({
    queryKey: recordKeys.summary(farmId, query),
    queryFn: () => api.get<FinancialSummary>(`/farms/${farmId}/financial-summary/${query}`),
    placeholderData: (previous) => previous,
  })
}

export function useCreateTransaction(farmId: number) {
  return useRecordMutation(farmId, (input: TransactionInput) =>
    api.post<Transaction>(`/farms/${farmId}/transactions/`, input),
  )
}

export function useUpdateTransaction(farmId: number, id: number) {
  return useRecordMutation(farmId, (input: Partial<TransactionInput>) =>
    api.patch<Transaction>(`/farms/${farmId}/transactions/${id}/`, input),
  )
}

export function useVoidTransaction(farmId: number) {
  return useRecordMutation(farmId, (id: number) =>
    api.delete(`/farms/${farmId}/transactions/${id}/`),
  )
}

/** A valid RWF amount: positive, at most 12 whole digits and 2 decimals (matches the API). */
export function isValidAmount(value: string): boolean {
  return /^\d{1,12}(\.\d{1,2})?$/.test(value.trim()) && Number(value) > 0
}

/** Where to change an entry that another record posted (DEC-25). */
export function originPath(farmId: number, txn: Transaction): string {
  const origin = txn.origin
  if (!origin) return `/farms/${farmId}/finance`
  if (origin.kind === 'planting_cycle') return `/farms/${farmId}/crops/${origin.id}`
  if (origin.kind === 'marketplace_order') return `/market/orders/${origin.id}`
  if (origin.kind === 'transport_request') return `/transport/requests/${origin.id}`
  return `/farms/${farmId}/livestock/${origin.kind === 'animal' ? 'animals' : 'batches'}/${origin.id}`
}

// --- All my farms (DEC-63): only farms I own or manage, enforced by the API --------------------
export type MyTransaction = Transaction & { farm: { id: number; name: string } }

export function useMyTransactions(
  filters: DateRange & { farm?: number; farm_type?: string; kind?: TransactionKind; page?: number },
) {
  const query = toQuery({ ...filters })
  return useQuery({
    queryKey: [...myFinanceKey, 'transactions', query],
    queryFn: () => api.get<Paginated<MyTransaction>>(`/finance/transactions/${query}`),
    placeholderData: (previous) => previous,
  })
}

export function useMyFinancialSummary(
  filters: DateRange & { farm?: number; farm_type?: string },
  enabled = true,
) {
  const query = toQuery({ ...filters })
  return useQuery({
    queryKey: [...myFinanceKey, 'summary', query],
    queryFn: () => api.get<FinancialSummary>(`/finance/summary/${query}`),
    placeholderData: (previous) => previous,
    enabled,
  })
}

/** Void an entry of any of my farms from the all-farms list. */
export function useVoidMyTransaction() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (txn: MyTransaction) => api.delete(`/farms/${txn.farm.id}/transactions/${txn.id}/`),
    onSuccess: (_, txn) => {
      void queryClient.invalidateQueries({ queryKey: recordKeys.farm(txn.farm.id) })
      void queryClient.invalidateQueries({ queryKey: myFinanceKey })
    },
  })
}
