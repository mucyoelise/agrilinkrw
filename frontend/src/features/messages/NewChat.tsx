import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { LoadingState } from '@/components/ui/spinner'
import { LoadError } from '@/components/ui/states'
import { useCurrentUser } from '@/features/auth/api'
import {
  useListing,
  useListingChats,
  useMyProfile,
  useStartInquiry,
  type PublicListing,
} from '@/features/marketplace/api'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'

import { ChatFrame, Composer, ProductQuote } from './ChatParts'

/** Opened by "Contact seller": reopens the running chat about this product, or prepares one. */
export function NewChat({ listingId }: { listingId: number }) {
  const { t } = useTranslation()
  const { data: user } = useCurrentUser()
  const chats = useListingChats(listingId)
  const listing = useListing(listingId)
  const myProfile = useMyProfile(Boolean(user))

  if (chats.isPending || listing.isPending) return <LoadingState label={t('common.loading')} />
  if (chats.isError) return <LoadError onRetry={() => void chats.refetch()} />
  const running = chats.data.results.find((c) => c.status !== 'closed')
  if (running) return <Navigate to={`/messages/${running.id}`} replace />
  if (listing.isError) {
    return isApiError(listing.error, 404) ? (
      <Alert variant="error">{t('market.listingNotFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void listing.refetch()} />
    )
  }
  if (myProfile.data?.id === listing.data.seller.id) {
    return <Alert variant="info">{t('market.contact.ownListing')}</Alert>
  }
  if (!user?.email_verified) {
    return <Alert variant="info">{t('market.contact.confirmEmail')}</Alert>
  }
  return <Draft listing={listing.data} />
}

const STARTERS = ['available', 'price', 'delivery'] as const

function Draft({ listing }: { listing: PublicListing }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const start = useStartInquiry(listing.id)
  const [message, setMessage] = useState('')
  const [quantity, setQuantity] = useState('')
  const errors = toFormErrors(start.error, t)
  const problem = errors.form ?? errors.fields.message

  function send() {
    start.mutate(
      { message: message.trim(), quantity_wanted: quantity.trim() || null },
      { onSuccess: (chat) => navigate(`/messages/${chat.id}`, { replace: true }) },
    )
  }

  return (
    <ChatFrame
      label={t('messages.chatWith', { name: listing.seller.shop_name })}
      back={`/market/listings/${listing.id}`}
      header={
        <h2 className="min-w-0 flex-1 truncate text-lg font-bold">{listing.seller.shop_name}</h2>
      }
    >
      <div className="bg-background flex-1 space-y-4 overflow-y-auto p-4">
        <p className="text-muted-foreground text-center text-sm">{t('messages.newHint')}</p>
        <div className="flex flex-wrap justify-center gap-2">
          {STARTERS.map((key) => (
            <Button
              key={key}
              size="sm"
              variant="outline"
              onClick={() => setMessage(t(`messages.starters.${key}`))}
            >
              {t(`messages.starters.${key}`)}
            </Button>
          ))}
        </div>
      </div>
      <div className="space-y-3 border-t p-3">
        <ProductQuote product={{ ...listing, photo: listing.photos[0] ?? null, isPublic: true }} />
        {problem && <Alert variant="error">{problem}</Alert>}
        <Field
          label={t('messages.quantity', { unit: t(`listingUnits.${listing.unit}`) })}
          optional={t('common.optional')}
          error={errors.fields.quantity_wanted}
        >
          <Input
            inputMode="decimal"
            className="max-w-40"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value.replace(',', '.'))}
          />
        </Field>
        <Composer value={message} onChange={setMessage} onSend={send} pending={start.isPending} />
        <p className="text-muted-foreground text-xs">{t('messages.privacy')}</p>
      </div>
    </ChatFrame>
  )
}
