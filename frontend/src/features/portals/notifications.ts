import { useCommunityMe } from '@/features/community/api'
import { useNotifications } from '@/features/marketplace/api'
import { useTransportNotifications } from '@/features/transport/api'

import type { Portal } from './portal'

export type NotificationItem = { key: string; count: number; to: string }

/** Everything the existing counters count, as one list. Nothing extra is stored. */
export function useWaitingItems(enabled: boolean, portals: Portal[]) {
  const market = useNotifications(enabled)
  const transport = useTransportNotifications(enabled)
  const community = useCommunityMe(enabled)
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
      count: portals.includes('transport') ? (transport.data?.provider ?? 0) : 0,
      to: '/transport/requests?role=provider',
    },
    {
      key: 'customerMessages',
      count: portals.includes('transport') ? (transport.data?.messages?.provider ?? 0) : 0,
      to: '/messages?role=provider',
    },
    { key: 'reports', count: community.data?.open_reports ?? 0, to: '/community/moderation' },
  ]
  const items = all.filter((item) => item.count > 0)
  const queries = [market, transport, community]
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
