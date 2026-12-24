import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { buttonVariants } from '@/components/ui/button-variants'
import { LoadingState } from '@/components/ui/loading'
import { LoadError } from '@/components/ui/states'
import type { TransportRequestDetail } from '@/features/transport/api'
import {
  useSendTransportMessage,
  useTransportChat,
  type TransportChatDetail,
} from '@/features/transport/chats'
import { StatusBadge } from '@/features/transport/parts'
import { RequestActions } from '@/features/transport/RequestActions'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'
import { formatCalendarDate, formatRWF } from '@/lib/format'

import { ChatEntry, ChatFrame, ChatLog, Composer, MessageBubble } from './ChatParts'

export function TransportChat({ id, listSearch }: { id: number; listSearch: string }) {
  const { t } = useTranslation()
  const chat = useTransportChat(id)

  if (chat.data) return <ChatView chat={chat.data} back={`/messages${listSearch}`} />
  if (chat.isError) {
    return isApiError(chat.error, 404) ? (
      <Alert variant="error">{t('messages.notFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void chat.refetch()} />
    )
  }
  return <LoadingState shape="chat" label={t('common.loading')} />
}

/** The latest step of a request both sides can see; recording it in finance is private. */
function lastStep(request: TransportRequestDetail) {
  return request.events.filter((e) => !e.event.startsWith('finance_')).at(-1)
}

/** Messages and requests as one conversation; a request sits where its latest step happened. */
function timeline(chat: TransportChatDetail) {
  return [
    ...chat.messages.map((message) => ({
      key: `m${message.id}`,
      at: message.created_at,
      fromMe: message.from_me,
      message,
    })),
    ...chat.requests.map((request) => {
      const step = lastStep(request)
      return {
        key: `r${request.id}-${request.status}-${step?.id}`,
        at: step?.created_at ?? request.created_at,
        fromMe: step?.by === 'me',
        request,
      }
    }),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
}

function ChatView({ chat, back }: { chat: TransportChatDetail; back: string }) {
  const { t } = useTranslation()
  const send = useSendTransportMessage(chat.id)
  const [message, setMessage] = useState('')
  const errors = toFormErrors(send.error, t)
  const problem = errors.form ?? errors.fields.message
  const isCustomer = chat.role === 'requester'
  const { provider } = chat
  const items = timeline(chat)
  const newest = items.at(-1)

  return (
    <ChatFrame
      label={t('messages.chatWith', { name: chat.counterpart })}
      back={back}
      header={
        <>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-bold">
              {isCustomer && !provider.suspended ? (
                <Link
                  to={`/transport/providers/${provider.id}`}
                  className="underline underline-offset-4 hover:decoration-2"
                >
                  {chat.counterpart}
                </Link>
              ) : (
                chat.counterpart
              )}
            </h2>
            <p className="text-muted-foreground truncate text-sm">
              {t(isCustomer ? 'messages.transport.company' : 'messages.transport.customer')}
            </p>
          </div>
          {isCustomer && !provider.suspended && provider.accepting_requests && (
            <Link
              to={`/transport/providers/${provider.id}`}
              className={buttonVariants({ size: 'sm', variant: 'outline' })}
            >
              {t('messages.transport.request')}
            </Link>
          )}
        </>
      }
    >
      <ChatLog follow={newest?.key ?? ''} newestFromMe={newest?.fromMe ?? false}>
        {items.map((item) => (
          <ChatEntry
            // A request keeps its place in React while its status changes, so open forms survive.
            key={'request' in item ? `r${item.request.id}` : item.key}
            fromMe={item.fromMe}
          >
            {'request' in item ? (
              <RequestCard request={item.request} />
            ) : (
              <MessageBubble message={item.message} />
            )}
          </ChatEntry>
        ))}
      </ChatLog>
      <div className="space-y-3 border-t p-3">
        {problem && <Alert variant="error">{problem}</Alert>}
        {provider.suspended ? (
          <Alert variant="info">{t('messages.transport.suspended')}</Alert>
        ) : (
          <Composer
            value={message}
            onChange={setMessage}
            pending={send.isPending}
            onSend={() => send.mutate(message.trim(), { onSuccess: () => setMessage('') })}
          />
        )}
        <p className="text-muted-foreground text-xs">{t('messages.transport.note')}</p>
      </div>
    </ChatFrame>
  )
}

/** A transport request inside the chat, with its next steps. */
function RequestCard({ request }: { request: TransportRequestDetail }) {
  const { t, i18n } = useTranslation()
  return (
    <article className="bg-card w-full max-w-md space-y-2 rounded-lg border-2 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">
          {t('transport.requests.number', { id: request.id })} ·{' '}
          {t('transport.requests.route', {
            from: request.pickup_district.name,
            to: request.dropoff_district.name,
          })}
        </p>
        <StatusBadge status={request.status} />
      </div>
      <p className="break-words">
        {request.load_description} · {formatCalendarDate(request.preferred_date, i18n.language)}
      </p>
      {request.quote_rwf && (
        <p>
          {t('transport.requests.quote')}:{' '}
          <span className="text-primary font-bold tabular-nums">
            {formatRWF(request.quote_rwf, i18n.language)}
          </span>
          {request.quote_note && <span className="block break-words">{request.quote_note}</span>}
        </p>
      )}
      {request.close_reason && <p className="break-words">{request.close_reason}</p>}
      <RequestActions request={request} />
      <Link
        to={`/transport/requests/${request.id}`}
        className="text-primary inline-block font-medium underline underline-offset-4 hover:decoration-2"
      >
        {t('messages.transport.details')}
      </Link>
    </article>
  )
}
