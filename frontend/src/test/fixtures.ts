import type { Activity } from '@/features/activities/api'
import type { CurrentUser } from '@/features/auth/api'
import type { CropType, PlantingCycle } from '@/features/crops/api'
import type { Dashboard } from '@/features/dashboard/api'
import type { Farm, Membership } from '@/features/farms/api'
import type { FinancialSummary, Transaction } from '@/features/finance/api'
import type { Animal, Batch, Species } from '@/features/livestock/api'
import type { Plot } from '@/features/plots/api'

export const healthy = {
  status: 'ok',
  database: 'ok',
  version: '0.1.0',
  time: '2026-11-20T10:00:00+02:00',
}

export function makeUser(overrides: Partial<CurrentUser> = {}): CurrentUser {
  return {
    id: 1,
    email: 'aline@example.com',
    email_verified: true,
    first_name: 'Aline',
    last_name: 'Uwase',
    phone_number: '',
    phone_verified: false,
    preferred_language: 'en',
    roles: ['farmer'],
    date_joined: '2026-11-20T08:00:00Z',
    is_system_admin: false,
    ...overrides,
  }
}

export function makeFarm(overrides: Partial<Farm> = {}): Farm {
  return {
    id: 10,
    name: 'Ubumwe Farm',
    farm_type: 'mixed',
    description: '',
    area_hectares: '2.5000',
    province: { id: 4, name: 'Northern Province' },
    district: { id: 24, name: 'Musanze' },
    sector: null,
    cell: null,
    village: null,
    location_details: '',
    my_role: 'owner',
    member_count: 1,
    created_at: '2026-11-20T08:00:00Z',
    updated_at: '2026-11-20T08:00:00Z',
    ...overrides,
  }
}

export function makeMember(
  id: number,
  role: Membership['role'],
  user: Partial<Membership['user']> = {},
): Membership {
  return {
    id,
    role,
    created_at: '2026-11-20T08:00:00Z',
    user: { id: id, email: `member${id}@example.com`, full_name: `Member ${id}`, ...user },
  }
}

/** The signed-in fixture user as it appears in a member list. */
export const meAsMember = { id: 1, email: 'aline@example.com', full_name: 'Aline Uwase' }

export const TODAY = '2026-11-21'

export function makePlot(overrides: Partial<Plot> = {}): Plot {
  return {
    id: 3,
    name: 'Valley plot',
    area_value: '50.0000',
    area_unit: 'are',
    area_hectares: '0.5000',
    notes: '',
    created_at: '2026-11-20T08:00:00Z',
    updated_at: '2026-11-20T08:00:00Z',
    ...overrides,
  }
}

export function makeActivity(overrides: Partial<Activity> = {}): Activity {
  return {
    id: 5,
    title: 'Weed the beans',
    category: 'weeding',
    date: TODAY,
    status: 'planned',
    plot: null,
    details: '',
    completed_at: null,
    created_by: { id: 1, full_name: 'Aline Uwase' },
    created_at: '2026-11-20T08:00:00Z',
    updated_at: '2026-11-20T08:00:00Z',
    ...overrides,
  }
}

export function makeTransaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 7,
    kind: 'expense',
    category: 'fertilizer',
    amount_rwf: '15000.00',
    date: TODAY,
    description: '',
    plot: null,
    planting_cycle: null,
    source: 'manual',
    origin: null,
    created_by: { id: 1, full_name: 'Aline Uwase' },
    created_at: '2026-11-20T08:00:00Z',
    updated_at: '2026-11-20T08:00:00Z',
    ...overrides,
  }
}

export function makeSummary(overrides: Partial<FinancialSummary> = {}): FinancialSummary {
  return {
    currency: 'RWF',
    date_from: '2026-10-23',
    date_to: TODAY,
    income: '0.00',
    expense: '0.00',
    net: '0.00',
    transaction_count: 0,
    by_category: [],
    ...overrides,
  }
}

export function makeDashboard(overrides: Partial<Dashboard> = {}): Dashboard {
  return {
    today: TODAY,
    agenda_start: TODAY,
    agenda_end: '2026-11-27',
    my_role: 'owner',
    plots: { count: 0, total_area_hectares: '0.0000' },
    activities: { total: 0, due_today: 0, overdue: 0, upcoming: 0, done_last_30_days: 0 },
    crops: { total_cycles: 0, growing_cycles: 0, harvests_last_30_days: 0 },
    livestock: { head_count: 0, animals: 0, active_batches: 0, by_species: [] },
    care: { reminders: [], overdue: 0, due_soon: 0, production_last_7_days: [] },
    agenda: [],
    overdue: [],
    finance: { ...makeSummary(), all_time_transaction_count: 0 },
    ...overrides,
  }
}

export const maizeType: CropType = { id: 1, name: 'Maize', category: 'cereal', custom: false }
export const beansType: CropType = { id: 2, name: 'Beans', category: 'legume', custom: false }

export function makeCycle(overrides: Partial<PlantingCycle> = {}): PlantingCycle {
  return {
    id: 4,
    crop_type: maizeType,
    variety: 'ZM 607',
    plot: { id: 3, name: 'Valley plot', archived: false },
    season_year: 2026,
    season: 'A',
    season_label: '2026A',
    planting_date: '2026-09-15',
    expected_harvest_date: '2027-01-20',
    ended_on: null,
    status: 'growing',
    notes: '',
    input_count: 0,
    harvest_count: 0,
    harvest_totals: [],
    finance: {
      currency: 'RWF',
      recorded_cost: '0.00',
      recorded_income: '0.00',
      profit: '0.00',
      entry_count: 0,
    },
    created_at: '2026-09-15T08:00:00Z',
    updated_at: '2026-09-15T08:00:00Z',
    ...overrides,
  }
}

export const cattleSpecies: Species = {
  id: 1,
  name: 'Cattle',
  default_tracking: 'individual',
  custom: false,
}
export const chickenSpecies: Species = {
  id: 5,
  name: 'Chicken',
  default_tracking: 'batch',
  custom: false,
}

export function makeAnimal(overrides: Partial<Animal> = {}): Animal {
  return {
    id: 21,
    species: cattleSpecies,
    tag: '015',
    name: 'Gatare',
    breed: 'Friesian',
    sex: 'female',
    birth_date: '2023-05-01',
    birth_date_estimated: false,
    mother: null,
    status: 'active',
    notes: '',
    arrival: {
      id: 31,
      movement_type: 'purchase',
      date: '2026-09-01',
      count: 1,
      count_change: 1,
      notes: '',
      price_rwf: '450000.00',
      created_by: null,
      created_at: '2026-09-01T08:00:00Z',
    },
    departure: null,
    created_at: '2026-09-01T08:00:00Z',
    updated_at: '2026-09-01T08:00:00Z',
    ...overrides,
  }
}

export function makeBatch(overrides: Partial<Batch> = {}): Batch {
  return {
    id: 41,
    species: chickenSpecies,
    name: 'Layers house 1',
    purpose: 'Eggs',
    started_on: '2026-09-01',
    notes: '',
    current_count: 200,
    movement_count: 1,
    created_at: '2026-09-01T08:00:00Z',
    updated_at: '2026-09-01T08:00:00Z',
    ...overrides,
  }
}

/** The parts of a chat message that most tests don't care about. */
export const plainMessage = { forwarded: false, reply_to: null, reactions: [] }
