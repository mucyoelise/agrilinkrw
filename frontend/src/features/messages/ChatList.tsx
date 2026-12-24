import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button-variants'
import { LoadingState } from '@/components/ui/spinner'
import { EmptyState, LoadError } from '@/components/ui/states'
import { useInquiries, type InquiryListItem } from '@/features/marketplace/api'
import { PhotoBox } from '@/features/marketplace/parts'
import { formatKigaliDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

const FILTERS = ['all', 'buying', 'selling'] as const
type Filter = (typeof FILTERS)[number]

export function ChatList({ activeId, show }: { activeId: number | null; show: string | null }) {
  const { t } = useTranslation()
  const [, setParams] = useSearchParams()
  const chats = useInquiries()
  const filter: Filter = show === 'buying' || show === 'selling' ? show : 'all'
  const all = chats.data?.results ?? []
  const inFilter = (value: Filter) =>
    all.filter((c) => value === 'all' || c.role === (value === 'buying' ? 'buyer' : 'seller'))
  const shown = inFilter(filter)

  return (
    <section aria-label={t('messages.list')} className="space-y-3">
      <div
        role="group"
        aria-label={t('messages.filter')}
        className="bg-muted flex w-fit rounded-md p-1"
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
                'min-h-9 rounded px-3 text-sm font-medium',
                filter === value
                  ? 'bg-card shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t(`messages.filters.${value}`)}
              {value !== 'all' && unread > 0 && (
                <span className="bg-primary text-primary-foreground ml-2 rounded-full px-1.5 text-xs">
                  {unread} <span className="sr-only">{t('messages.unread')}</span>
                </span>
              )}
            </button>
          )
        })}
      </div>
      {chats.isPending && <LoadingState label={t('common.loading')} />}
      {chats.isError && <LoadError onRetry={() => void chats.refetch()} />}
      {chats.data && shown.length === 0 && (
        <EmptyState
          title={t('messages.empty.title')}
          body={t(`messages.empty.${filter}`)}
          action={
            filter !== 'selling' && (
              <Link to="/market" className={buttonVariants()}>
                {t('overview.browse')}
              </Link>
            )
          }
        />
      )}
      {shown.length > 0 && (
        <ul className="bg-card divide-y overflow-hidden rounded-lg border shadow-sm lg:max-h-[calc(100dvh-15rem)] lg:overflow-y-auto">
          {shown.map((chat) => (
            <li key={chat.id}>
              <ChatRow
                chat={chat}
                active={chat.id === activeId}
                search={filter === 'all' ? '' : `?show=${filter}`}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function ChatRow({
  chat,
  active,
  search,
}: {
  chat: InquiryListItem
  active: boolean
  search: string
}) {
  const { t, i18n } = useTranslation()
  const { preview } = chat
  const text = preview.kind === 'offer' ? t('messages.offerPreview') : preview.text
  // The open chat is being read, even if the list has not caught up yet.
  const unread = chat.unread && !active
  return (
    <Link
      to={`/messages/${chat.id}${search}`}
      aria-current={active ? 'page' : undefined}
      className={cn('hover:bg-accent/40 flex items-start gap-3 p-3', active && 'bg-accent')}
    >
      <PhotoBox
        photo={chat.listing.photo ?? undefined}
        alt=""
        className="size-12 shrink-0 text-2xl"
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className={cn('truncate', unread ? 'font-bold' : 'font-medium')}>
            {chat.counterpart}
          </span>
          <span className="text-muted-foreground shrink-0 text-xs">
            {formatKigaliDateTime(chat.last_message_at, i18n.language)}
          </span>
        </span>
        <span className="text-primary block truncate text-xs font-medium">
          {chat.listing.title}
        </span>
        <span className="flex items-center gap-2">
          <span
            className={cn(
              'min-w-0 flex-1 truncate text-sm',
              unread ? 'font-semibold' : 'text-muted-foreground',
            )}
          >
            {preview.from_me ? t('messages.fromYou', { text }) : text}
          </span>
          {chat.status === 'closed' && (
            <Badge variant="outline">{t('inquiryStatuses.buyer.closed')}</Badge>
          )}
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
