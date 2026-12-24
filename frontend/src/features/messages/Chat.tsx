import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { LoadingState } from '@/components/ui/spinner'
import { LoadError } from '@/components/ui/states'
import {
  unitAmount,
  useCloseInquiry,
  useInquiry,
  useSendMessage,
  type InquiryDetail,
  type InquiryStatus,
} from '@/features/marketplace/api'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'
import { formatKigaliDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

import { ChatFrame, Composer, ProductQuote } from './ChatParts'
import { OfferForm, OfferItem } from './Offers'

const STATUS_VARIANT: Record<InquiryStatus, 'warning' | 'success' | 'outline'> = {
  open: 'warning',
  answered: 'success',
  closed: 'outline',
}

export function Chat({ id, listSearch }: { id: number; listSearch: string }) {
  const { t } = useTranslation()
  const chat = useInquiry(id)

  if (chat.data) return <ChatView chat={chat.data} back={`/messages${listSearch}`} />
  if (chat.isError) {
    return isApiError(chat.error, 404) ? (
      <Alert variant="error">{t('messages.notFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void chat.refetch()} />
    )
  }
  return <LoadingState label={t('common.loading')} />
}

/** Messages and offers as one conversation, oldest first. */
function timeline(chat: InquiryDetail) {
  return [
    ...chat.messages.map((message) => ({ key: `m${message.id}`, at: message.created_at, message })),
    ...chat.offers.map((offer) => ({ key: `o${offer.id}`, at: offer.created_at, offer })),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
}

function ChatView({ chat, back }: { chat: InquiryDetail; back: string }) {
  const { t, i18n } = useTranslation()
  const send = useSendMessage(chat.id)
  const close = useCloseInquiry(chat.id)
  const [message, setMessage] = useState('')
  const [offering, setOffering] = useState(false)
  const errors = toFormErrors(send.error ?? close.error, t)
  const problem = errors.form ?? errors.fields.message
  const closed = chat.status === 'closed'
  const listingOpen = chat.listing.status === 'published'
  const pendingOffer = chat.offers.some((o) => o.status === 'pending')
  const items = timeline(chat)
  const firstMessageId = chat.messages[0]?.id

  // Follow new messages, unless the reader scrolled up to earlier ones.
  const scroller = useRef<HTMLDivElement>(null)
  const atEnd = useRef(true)
  const newest = items.at(-1)?.key
  useEffect(() => {
    const box = scroller.current
    if (box && atEnd.current) box.scrollTop = box.scrollHeight
  }, [newest, offering])

  const product = (
    <ProductQuote
      product={{ ...chat.listing, isPublic: listingOpen }}
      note={
        chat.quantity_wanted &&
        t('messages.wants', {
          amount: unitAmount(chat.quantity_wanted, chat.listing.unit, t, i18n.language),
        })
      }
    />
  )

  return (
    <ChatFrame
      label={t('messages.chatWith', { name: chat.counterpart })}
      back={back}
      header={
        <>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-bold">{chat.counterpart}</h2>
            <p className="text-muted-foreground truncate text-sm">
              {t(chat.role === 'buyer' ? 'messages.seller' : 'messages.buyer')} ·{' '}
              {chat.listing.title}
            </p>
          </div>
          <Badge variant={STATUS_VARIANT[chat.status]} className="hidden sm:inline-flex">
            {t(`inquiryStatuses.${chat.role}.${chat.status}`)}
          </Badge>
          {!closed && (
            <Button
              size="sm"
              variant="outline"
              disabled={close.isPending}
              onClick={() => {
                if (window.confirm(t('messages.closeConfirm'))) close.mutate()
              }}
            >
              {t('messages.close')}
            </Button>
          )}
        </>
      }
    >
      <div
        ref={scroller}
        role="log"
        aria-label={t('messages.conversation')}
        tabIndex={0}
        onScroll={(e) => {
          const box = e.currentTarget
          atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80
        }}
        className="bg-background flex-1 overflow-y-auto p-4"
      >
        <ol className="space-y-3">
          {items.map((item) => {
            if ('offer' in item) {
              return (
                <li
                  key={item.key}
                  className={cn('flex', item.offer.from_me ? 'justify-end' : 'justify-start')}
                >
                  <OfferItem
                    offer={item.offer}
                    inquiry={chat}
                    onCounter={
                      !closed && listingOpen && !offering ? () => setOffering(true) : undefined
                    }
                  />
                </li>
              )
            }
            const m = item.message
            return (
              <li
                key={item.key}
                className={cn('flex', m.from_me ? 'justify-end' : 'justify-start')}
              >
                <div
                  className={cn(
                    'max-w-[85%] space-y-2 rounded-2xl border px-3 py-2 text-sm sm:max-w-[70%]',
                    m.from_me ? 'bg-accent rounded-br-sm' : 'bg-card rounded-bl-sm',
                  )}
                >
                  {m.id === firstMessageId && product}
                  <p className="break-words whitespace-pre-line">
                    <span className="sr-only">{m.from_me ? t('messages.you') : m.sender}: </span>
                    {m.body}
                  </p>
                  <p className="text-muted-foreground text-right text-xs">
                    {formatKigaliDateTime(m.created_at, i18n.language)}
                  </p>
                </div>
              </li>
            )
          })}
        </ol>
      </div>

      <div className="max-h-[60%] space-y-3 overflow-y-auto border-t p-3">
        {problem && <Alert variant="error">{problem}</Alert>}
        {closed ? (
          <Alert variant="info">{t('messages.closedNote')}</Alert>
        ) : offering && listingOpen ? (
          <OfferForm inquiry={chat} counter={pendingOffer} onDone={() => setOffering(false)} />
        ) : (
          <>
            <Composer
              value={message}
              onChange={setMessage}
              pending={send.isPending}
              onSend={() => {
                atEnd.current = true
                send.mutate(message.trim(), { onSuccess: () => setMessage('') })
              }}
            />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              {listingOpen && (
                <Button size="sm" variant="outline" onClick={() => setOffering(true)}>
                  {t(pendingOffer ? 'market.offers.counter' : 'market.offers.make')}
                </Button>
              )}
              <p className="text-muted-foreground min-w-0 flex-1 basis-56 text-xs">
                {t(listingOpen ? 'messages.offerNote' : 'messages.unlisted')}
              </p>
            </div>
          </>
        )}
      </div>
    </ChatFrame>
  )
}
