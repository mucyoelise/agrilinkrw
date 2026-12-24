import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button-variants'
import { TransportIcon } from '@/components/ui/icons'
import { LoadingState } from '@/components/ui/loading'
import { EmptyState, LoadError } from '@/components/ui/states'
import { useInquiries, type Photo } from '@/features/marketplace/api'
import { PhotoBox } from '@/features/marketplace/parts'
import { usePortal } from '@/features/portals/portal'
import { useTransportChats } from '@/features/transport/chats'
import { formatKigaliDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

const FILTERS = ['all', 'buying', 'selling', 'transport'] as const
type Filter = (typeof FILTERS)[number]

type Row = {
  path: string
  group: Exclude<Filter, 'all'>
  counterpart: string
  subject: string
  photo?: Photo
  text: string
  fromMe: boolean
  at: string
  unread: boolean
  closed: boolean
}

/** Product chats and transport chats, newest first, as the current portal shows them. */
function useRows() {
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
      path: `/messages/${chat.id}`,
      group: chat.role === 'buyer' ? ('buying' as const) : ('selling' as const),
      counterpart: chat.counterpart,
      subject: chat.listing.title,
      photo: chat.listing.photo ?? undefined,
      text: chat.preview.kind === 'offer' ? t('messages.offerPreview') : chat.preview.text,
      fromMe: chat.preview.from_me,
      at: chat.last_message_at,
      unread: chat.unread,
      closed: chat.status === 'closed',
    })),
    ...(transport.data?.results ?? []).map((chat) => ({
      path: `/messages/transport/${chat.id}`,
      group: 'transport' as const,
      counterpart: chat.counterpart,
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
    })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))

  const queries = companyOnly ? [transport] : [market, transport]
  return {
    rows,
    isCompany,
    isPending: queries.some((q) => q.isPending),
    isError: queries.some((q) => q.isError),
    refetch: () => queries.forEach((q) => void q.refetch()),
  }
}

export function ChatList({ activePath }: { activePath: string | null }) {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const { rows, isCompany, ...chats } = useRows()
  const wanted = params.get('show')
  const filter: Filter = isCompany ? 'all' : (FILTERS.find((f) => f === wanted) ?? 'all')
  const inFilter = (value: Filter) => rows.filter((c) => value === 'all' || c.group === value)
  const shown = inFilter(filter)
  // Keeps companies in their portal, and everyone else in the filter they chose.
  const search = isCompany ? '?role=provider' : filter === 'all' ? '' : `?show=${filter}`
  const browse = filter === 'transport' ? '/transport' : '/market'

  return (
    <section aria-label={t('messages.list')} className="space-y-3">
      {!isCompany && (
        <div
          role="group"
          aria-label={t('messages.filter')}
          className="bg-muted flex w-fit flex-wrap rounded-md p-1"
        >
          {FILTERS.map((value) => {
            const unread = inFilter(value).filter((c) => c.unread).length
            return (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setParams(value === 'all' ? {} : { show: value }, { replace: true })}
                className={cn(
                  'min-h-9 rounded px-2.5 text-sm font-medium',
                  filter === value
                    ? 'bg-card shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {t(`messages.filters.${value}`)}
                {value !== 'all' && unread > 0 && (
                  <span className="bg-primary text-primary-foreground ml-1.5 rounded-full px-1.5 text-xs">
                    {unread} <span className="sr-only">{t('messages.unread')}</span>
                  </span>
                )}
              </button>
            )
          })}
        </div>
      )}
      {chats.isPending && <LoadingState label={t('common.loading')} />}
      {chats.isError && <LoadError onRetry={chats.refetch} />}
      {!chats.isPending && !chats.isError && shown.length === 0 && (
        <EmptyState
          title={t('messages.empty.title')}
          body={t(`messages.empty.${isCompany ? 'company' : filter}`)}
          action={
            !isCompany &&
            filter !== 'selling' && (
              <Link to={browse} className={buttonVariants()}>
                {t(filter === 'transport' ? 'overview.findTransport' : 'overview.browse')}
              </Link>
            )
          }
        />
      )}
      {shown.length > 0 && (
        <ul className="bg-card divide-y overflow-hidden rounded-lg border shadow-sm lg:max-h-[calc(100dvh-15rem)] lg:overflow-y-auto">
          {shown.map((chat) => (
            <li key={chat.path}>
              <ChatRow chat={chat} active={chat.path === activePath} search={search} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function ChatRow({ chat, active, search }: { chat: Row; active: boolean; search: string }) {
  const { t, i18n } = useTranslation()
  // The open chat is being read, even if the list has not caught up yet.
  const unread = chat.unread && !active
  return (
    <Link
      to={`${chat.path}${search}`}
      aria-current={active ? 'page' : undefined}
      className={cn('hover:bg-accent/40 flex items-start gap-3 p-3', active && 'bg-accent')}
    >
      {chat.group === 'transport' ? (
        <span className="bg-accent text-primary flex size-12 shrink-0 items-center justify-center rounded-md">
          <TransportIcon />
        </span>
      ) : (
        <PhotoBox photo={chat.photo} alt="" className="size-12 shrink-0 text-2xl" />
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className={cn('truncate', unread ? 'font-bold' : 'font-medium')}>
            {chat.counterpart}
          </span>
          <span className="text-muted-foreground shrink-0 text-xs">
            {formatKigaliDateTime(chat.at, i18n.language)}
          </span>
        </span>
        <span className="text-primary block truncate text-xs font-medium">{chat.subject}</span>
        <span className="flex items-center gap-2">
          <span
            className={cn(
              'min-w-0 flex-1 truncate text-sm',
              unread ? 'font-semibold' : 'text-muted-foreground',
            )}
          >
            {chat.fromMe ? t('messages.fromYou', { text: chat.text }) : chat.text}
          </span>
          {chat.closed && <Badge variant="outline">{t('inquiryStatuses.buyer.closed')}</Badge>}
          {unread && (
            <span className="bg-primary size-2.5 shrink-0 rounded-full">
              <span className="sr-only">{t('messages.unread')}</span>
            </span>
          )}
        </span>
      </span>
    </Link>
  )
}
