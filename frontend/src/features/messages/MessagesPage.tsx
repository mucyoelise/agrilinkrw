import { useTranslation } from 'react-i18next'
import { useLocation, useParams, useSearchParams } from 'react-router'

import { cn } from '@/lib/utils'

import { Chat } from './Chat'
import { ChatList } from './ChatList'
import { NewChat } from './NewChat'

/**
 * The inbox: chats on the left, the open one on the right. Phones show one at a time.
 * Serves /messages, /messages/:inquiryId and /messages/new/:listingId.
 */
export function MessagesPage() {
  const { t } = useTranslation()
  const { inquiryId, listingId } = useParams()
  const { search } = useLocation()
  const [params] = useSearchParams()
  const isOpen = Boolean(inquiryId ?? listingId)

  return (
    <div className="space-y-4">
      <div className={cn(isOpen && 'hidden sm:block')}>
        <h1 className="text-2xl font-bold">{t('messages.title')}</h1>
        <p className="text-muted-foreground text-sm">{t('messages.description')}</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
        <div className={cn('min-w-0', isOpen && 'hidden lg:block')}>
          <ChatList activeId={Number(inquiryId) || null} show={params.get('show')} />
        </div>
        <div className={cn('min-w-0', !isOpen && 'hidden lg:block')}>
          {inquiryId && <Chat key={inquiryId} id={Number(inquiryId)} listSearch={search} />}
          {listingId && <NewChat key={listingId} listingId={Number(listingId)} />}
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
