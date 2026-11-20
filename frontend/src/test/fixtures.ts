import type { CurrentUser } from '@/features/auth/api'
import type { Farm, Membership } from '@/features/farms/api'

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
