import { useTranslation } from 'react-i18next'
import { useLocation, useParams } from 'react-router'

import { usePortal } from '@/features/portals/portal'
import { cn } from '@/lib/utils'

import { Chat } from './Chat'
import { ChatList } from './ChatList'
import { NewChat } from './NewChat'
import { NewTransportChat } from './NewTransportChat'
import { TransportChat } from './TransportChat'

/**
 * The inbox: chats on the left, the open one on the right. Phones show one at a time.
 * Serves /messages, a product chat (/messages/:inquiryId, /messages/new/:listingId) and a chat
 * with a transport company (/messages/transport/:chatId, /messages/transport/new/:providerId).
 */
export function MessagesPage() {
  const { t } = useTranslation()
  const { inquiryId, listingId, chatId, providerId } = useParams()
  const { pathname, search } = useLocation()
  const isCompany = usePortal().portal === 'transport'
  const isOpen = Boolean(inquiryId ?? listingId ?? chatId ?? providerId)

  return (
    <div className="space-y-4">
      <div className={cn(isOpen && 'hidden sm:block')}>
        <h1 className="text-2xl font-bold">{t('messages.title')}</h1>
        <p className="text-muted-foreground text-sm">
          {t(isCompany ? 'messages.transport.description' : 'messages.description')}
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
        <div className={cn('min-w-0', isOpen && 'hidden lg:block')}>
          <ChatList activePath={isOpen ? pathname : null} />
        </div>
        <div className={cn('min-w-0', !isOpen && 'hidden lg:block')}>
          {inquiryId && <Chat key={inquiryId} id={Number(inquiryId)} listSearch={search} />}
          {listingId && <NewChat key={listingId} listingId={Number(listingId)} />}
          {chatId && <TransportChat key={chatId} id={Number(chatId)} listSearch={search} />}
          {providerId && <NewTransportChat key={providerId} providerId={Number(providerId)} />}
          {!isOpen && (
            <div className="text-muted-foreground bg-card flex h-full min-h-64 items-center justify-center rounded-lg border p-6 text-center text-sm shadow-sm">
              {t('messages.pick')}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
