import { useCurrentUser } from '@/features/auth/api'
import { useCommunityMe } from '@/features/community/api'
import { managedBy, useMyCooperatives } from '@/features/cooperatives/api'
import { useNotifications } from '@/features/marketplace/api'
import { useMonitoring } from '@/features/monitoring/api'
import { useTransportNotifications } from '@/features/transport/api'

import { portalsOf } from './portal'

export type NotificationItem = {
  key: string
  count: number
  to: string
  /** The cooperative an item is about; someone can manage several. */
  coop?: { id: number; name: string }
}

/**
 * Everything the existing counters count for this account, in all its portals, as one list.
 * Nothing extra is stored, and the API decides what each counter may include.
 */
export function useWaitingItems() {
  const { data: user } = useCurrentUser()
  const portals = user ? portalsOf(user) : []
  const isAdmin = Boolean(user?.is_system_admin)
  const isMember = Boolean(user) && !isAdmin
  const isCompany = portals.includes('transport')
  const isCoop = portals.includes('coop')
  const market = useNotifications(isMember)
  const transport = useTransportNotifications(isMember)
  const community = useCommunityMe(Boolean(user))
  const coops = useMyCooperatives(isCoop)
  const totals = useMonitoring(isAdmin)
  const system = isAdmin ? totals.data : undefined

  const all: NotificationItem[] = [
    { key: 'inquiriesBuying', count: market.data?.buying ?? 0, to: '/messages?show=buying' },
    {
      key: 'inquiriesSelling',
      count: market.data?.selling ?? 0,
      to: '/messages?show=selling',
    },
    {
      key: 'transportMessages',
      count: transport.data?.messages?.requester ?? 0,
      to: '/messages?show=transport',
    },
    { key: 'ordersBuying', count: market.data?.orders?.buying ?? 0, to: '/market/orders' },
    {
      key: 'ordersSelling',
      count: market.data?.orders?.selling ?? 0,
      to: '/market/orders?role=selling',
    },
    { key: 'quotes', count: transport.data?.requester ?? 0, to: '/transport/requests' },
    {
      key: 'jobs',
      count: isCompany ? (transport.data?.provider ?? 0) : 0,
      to: '/transport/requests?role=provider',
    },
    {
      key: 'customerMessages',
      count: isCompany ? (transport.data?.messages?.provider ?? 0) : 0,
      to: '/messages?role=provider',
    },
    ...managedBy(isCoop ? coops.data : undefined).map((m) => ({
      key: 'coopRequests',
      count: m.pending_requests ?? 0,
      to: `/coop/members?coop=${m.cooperative_id}`,
      coop: { id: m.cooperative_id, name: m.name },
    })),
    {
      key: 'registrations',
      count: (system?.users.pending ?? 0) + (system?.users.role_requests ?? 0),
      to: '/system/registrations',
    },
    {
      key: 'cooperatives',
      count: system?.cooperatives?.pending ?? 0,
      to: '/system/registrations',
    },
    {
      key: 'reviews',
      count: system
        ? system.marketplace.shops.not_reviewed + system.transport.providers.not_reviewed
        : 0,
      to: '/system/reviews',
    },
    { key: 'reports', count: community.data?.open_reports ?? 0, to: '/community/moderation' },
  ]
  const items = all.filter((item) => item.count > 0)
  // A counter this account doesn't use never loads, so it must not count as still loading.
  const queries = [
    ...(isMember ? [market, transport] : []),
    ...(isCoop ? [coops] : []),
    ...(isAdmin ? [totals] : []),
    community,
  ]
  return {
    items,
    total: items.reduce((sum, item) => sum + item.count, 0),
    messages: (market.data?.total ?? 0) + (transport.data?.messages?.requester ?? 0),
    orders: market.data?.orders?.total ?? 0,
    quotes: transport.data?.requester ?? 0,
    reports: community.data?.open_reports ?? 0,
    isPending: queries.some((q) => q.isPending),
    isError: queries.some((q) => q.isError),
    refetch: () => queries.forEach((q) => void q.refetch()),
  }
}
