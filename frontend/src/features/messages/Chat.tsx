import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { LoadingState } from '@/components/ui/loading'
import { LoadError } from '@/components/ui/states'
import {
  unitAmount,
  useCloseInquiry,
  useInquiry,
  useReact,
  useSendMessage,
  type ChatMessage,
  type InquiryDetail,
  type InquiryStatus,
} from '@/features/marketplace/api'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'

import { ChatEntry, ChatFrame, ChatLog, Composer, ProductQuote } from './ChatParts'
import { ForwardDialog } from './ForwardDialog'
import { MessageBubble } from './MessageBubble'
import { OfferForm, OfferItem } from './Offers'

const STATUS_VARIANT: Record<InquiryStatus, 'warning' | 'success' | 'outline'> = {
  open: 'warning',
  answered: 'success',
  closed: 'outline',
}

export function Chat({ id, listSearch }: { id: number; listSearch: string }) {
  const { t } = useTranslation()
  const chat = useInquiry(id)

  if (chat.data) return <ChatView chat={chat.data} listSearch={listSearch} />
  if (chat.isError) {
    return isApiError(chat.error, 404) ? (
      <Alert variant="error">{t('messages.notFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void chat.refetch()} />
    )
  }
  return <LoadingState shape="chat" label={t('common.loading')} />
}

/** Messages and offers as one conversation, oldest first. */
function timeline(chat: InquiryDetail) {
  return [
    ...chat.messages.map((message) => ({ key: `m${message.id}`, at: message.created_at, message })),
    ...chat.offers.map((offer) => ({ key: `o${offer.id}`, at: offer.created_at, offer })),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
}

function ChatView({ chat, listSearch }: { chat: InquiryDetail; listSearch: string }) {
  const { t, i18n } = useTranslation()
  const send = useSendMessage(chat.id)
  const close = useCloseInquiry(chat.id)
  const react = useReact(chat.id)
  const [message, setMessage] = useState('')
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null)
  const [forwarding, setForwarding] = useState<ChatMessage | null>(null)
  const [offering, setOffering] = useState(false)
  const errors = toFormErrors(send.error ?? react.error ?? close.error, t)
  const problem = errors.form ?? errors.fields.message
  const closed = chat.status === 'closed'
  const listingOpen = chat.listing.status === 'published'
  const pendingOffer = chat.offers.some((o) => o.status === 'pending')
  const items = timeline(chat)

  function sendMessage() {
    // An error from an earlier reaction no longer matters.
    react.reset()
    send.mutate(
      { message: message.trim(), reply_to: replyTo?.id },
      {
        onSuccess: () => {
          setMessage('')
          setReplyTo(null)
        },
      },
    )
  }
  const firstMessageId = chat.messages[0]?.id

  const newest = items.at(-1)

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
      back={`/messages${listSearch}`}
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
      <ChatLog
        follow={`${newest?.key}-${offering}`}
        newestFromMe={
          newest !== undefined && ('offer' in newest ? newest.offer : newest.message).from_me
        }
      >
        {items.map((item) =>
          'offer' in item ? (
            <ChatEntry key={item.key} fromMe={item.offer.from_me}>
              <OfferItem
                offer={item.offer}
                inquiry={chat}
                onCounter={
                  !closed && listingOpen && !offering ? () => setOffering(true) : undefined
                }
              />
            </ChatEntry>
          ) : (
            <ChatEntry key={item.key} fromMe={item.message.from_me}>
              <MessageBubble
                message={item.message}
                onReact={
                  closed
                    ? undefined
                    : (emoji) => {
                        send.reset()
                        react.mutate({ id: item.message.id, emoji })
                      }
                }
                onReply={
                  closed
                    ? undefined
                    : () => {
                        setOffering(false)
                        setReplyTo(item.message)
                      }
                }
                onForward={() => setForwarding(item.message)}
              >
                {item.message.id === firstMessageId && product}
              </MessageBubble>
            </ChatEntry>
          ),
        )}
      </ChatLog>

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
              replyTo={replyTo}
              onCancelReply={() => setReplyTo(null)}
              onSend={sendMessage}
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
      {forwarding && (
        <ForwardDialog
          message={forwarding}
          chat="product"
          chatId={chat.id}
          listSearch={listSearch}
          onClose={() => setForwarding(null)}
        />
      )}
    </ChatFrame>
  )
}
