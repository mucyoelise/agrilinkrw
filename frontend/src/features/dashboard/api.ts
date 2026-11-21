import { useQuery } from '@tanstack/react-query'

import type { Activity } from '@/features/activities/api'
import type { FarmRole } from '@/features/farms/api'
import { recordKeys } from '@/features/farms/records'
import type { FinancialSummary } from '@/features/finance/api'
import type { Reminder } from '@/features/livestock/care'
import { api } from '@/lib/api'

export type Dashboard = {
  today: string
  agenda_start: string
  agenda_end: string
  my_role: FarmRole
  plots: { count: number; total_area_hectares: string }
  activities: {
    total: number
    due_today: number
    overdue: number
    upcoming: number
    done_last_30_days: number
  }
  crops: { total_cycles: number; growing_cycles: number; harvests_last_30_days: number }
  livestock: {
    head_count: number
    animals: number
    active_batches: number
    by_species: { species: { id: number; name: string }; total: number }[]
  }
  care: {
    reminders: Reminder[]
    overdue: number
    due_soon: number
    production_last_7_days: { product: string; unit: string; quantity: string }[]
  }
  agenda: Activity[]
  overdue: Activity[]
  /** Null for members who may not see finances (workers). */
  finance: (FinancialSummary & { all_time_transaction_count: number }) | null
}

export function useDashboard(farmId: number) {
  return useQuery({
    queryKey: recordKeys.dashboard(farmId),
    queryFn: () => api.get<Dashboard>(`/farms/${farmId}/dashboard/`),
  })
}
