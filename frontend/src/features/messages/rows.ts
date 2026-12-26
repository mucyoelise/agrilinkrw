import { useTranslation } from 'react-i18next'

import { useInquiries, type Photo } from '@/features/marketplace/api'
import { usePortal } from '@/features/portals/portal'
import { useTransportChats } from '@/features/transport/chats'

export const FILTERS = ['all', 'buying', 'selling', 'transport'] as const
export type Filter = (typeof FILTERS)[number]

export type Row = {
  id: number
  path: string
  group: Exclude<Filter, 'all'>
  counterpart: string
  subject: string
  /** The listing, or the transport company. */
  subjectId: number
  photo?: Photo
  text: string
  fromMe: boolean
  at: string
  unread: boolean
  closed: boolean
  /** Closed chats and suspended companies can't be written to. */
  canWrite: boolean
}

/** Product chats and transport chats, newest first, as the current portal shows them. */
export function useRows() {
  const { t } = useTranslation()
  const { portal, portals } = usePortal()
  const isCompany = portal === 'transport'
  // A company that also has the user portal keeps its private chats there.
  const companyOnly = isCompany && portals.includes('user')
  const market = useInquiries(!companyOnly)
  const role = companyOnly ? 'provider' : isCompany ? undefined : 'requester'
  const transport = useTransportChats({ role })

  const rows: Row[] = [
    ...(market.data?.results ?? []).map((chat) => ({
      id: chat.id,
      path: `/messages/${chat.id}`,
      group: chat.role === 'buyer' ? ('buying' as const) : ('selling' as const),
      counterpart: chat.counterpart,
      subject: chat.listing.title,
      subjectId: chat.listing.id,
      photo: chat.listing.photo ?? undefined,
      text: chat.preview.kind === 'offer' ? t('messages.offerPreview') : chat.preview.text,
      fromMe: chat.preview.from_me,
      at: chat.last_message_at,
      unread: chat.unread,
      closed: chat.status === 'closed',
      canWrite: chat.status !== 'closed',
    })),
    ...(transport.data?.results ?? []).map((chat) => ({
      id: chat.id,
      path: `/messages/transport/${chat.id}`,
      group: 'transport' as const,
      counterpart: chat.counterpart,
      subjectId: chat.provider.id,
      subject: t(
        chat.role === 'requester' ? 'messages.transport.company' : 'messages.transport.customer',
      ),
      text:
        chat.preview.kind === 'request'
          ? t('messages.transport.requestPreview')
          : chat.preview.text,
      fromMe: chat.preview.from_me,
      at: chat.last_message_at,
      unread: chat.unread,
      closed: false,
      canWrite: !chat.provider.suspended,
    })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))

  const queries = companyOnly ? [transport] : [market, transport]
  return {
    rows,
    isCompany,
    /** The company portal only holds chats that customers started. */
    companyOnly,
    isPending: queries.some((q) => q.isPending),
    isError: queries.some((q) => q.isError),
    refetch: () => queries.forEach((q) => void q.refetch()),
  }
}
