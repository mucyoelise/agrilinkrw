import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { buttonVariants } from '@/components/ui/button-variants'
import { LoadingState } from '@/components/ui/loading'
import { LoadError } from '@/components/ui/states'
import { useCurrentUser } from '@/features/auth/api'
import { isApiError } from '@/lib/api'
import { formatCalendarDate } from '@/lib/format'

import { useListing, useMyProfile, type PublicListing, placeLabel } from './api'
import { PhotoBox, Price, Quantity, ReviewedBadge } from './parts'

export function ListingPage() {
  const { t } = useTranslation()
  const id = Number(useParams().listingId)
  const listing = useListing(id)
  if (listing.isPending) return <LoadingState shape="detail" label={t('common.loading')} />
  if (listing.isError) {
    return isApiError(listing.error, 404) ? (
      <div className="space-y-4">
        <Alert variant="error">{t('market.listingNotFound')}</Alert>
        <Link to="/market" className="text-primary underline underline-offset-4 hover:decoration-2">
          {t('market.back')}
        </Link>
      </div>
    ) : (
      <LoadError onRetry={() => void listing.refetch()} />
    )
  }
  return <ListingView listing={listing.data} />
}

function ListingView({ listing }: { listing: PublicListing }) {
  const { t, i18n } = useTranslation()
  const [active, setActive] = useState(0)
  const photo = listing.photos[active]

  return (
    <div className="space-y-6">
      <Link
        to="/market"
        className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
      >
        ← {t('market.back')}
      </Link>
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-3">
          <PhotoBox photo={photo} alt={listing.title} className="aspect-[4/3] w-full" />
          {listing.photos.length > 1 && (
            <ul className="flex gap-2" aria-label={t('market.photos')}>
              {listing.photos.map((p, i) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => setActive(i)}
                    aria-label={t('market.showPhoto', { n: i + 1 })}
                    aria-pressed={i === active}
                    className="aria-pressed:ring-primary rounded-md ring-offset-2 aria-pressed:ring-2"
                  >
                    <PhotoBox photo={p} alt="" className="size-16" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="space-y-4">
          <div>
            <p className="text-muted-foreground text-sm">
              {t(`listingCategories.${listing.category}`)}
            </p>
            <h1 className="text-2xl font-bold break-words">{listing.title}</h1>
            <p className="mt-2 text-xl">
              <Price price={listing.price_rwf} unit={listing.unit} />
            </p>
            <p className="text-muted-foreground text-sm">
              <Quantity quantity={listing.quantity} unit={listing.unit} /> ·{' '}
              {placeLabel(listing.location)}
            </p>
            <p className="text-muted-foreground text-xs">
              {t('market.publishedOn', {
                date: formatCalendarDate(listing.published_at.slice(0, 10), i18n.language),
              })}
            </p>
          </div>
          {listing.description && (
            <p className="text-sm whitespace-pre-line">{listing.description}</p>
          )}
          <Link
            to={`/market/sellers/${listing.seller.id}`}
            className="bg-card hover:border-primary flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm shadow-sm"
          >
            <span className="text-muted-foreground">{t('market.soldBy')}</span>
            <span className="font-medium">{listing.seller.shop_name}</span>
            <ReviewedBadge reviewed={listing.seller.reviewed} />
          </Link>
          <ContactSeller listing={listing} />
        </div>
      </div>
      <p className="text-muted-foreground text-xs">{t('market.disclaimer')}</p>
    </div>
  )
}

/** Opens the chat about this product; the chat box shows it as the thing being asked about. */
function ContactSeller({ listing }: { listing: PublicListing }) {
  const { t } = useTranslation()
  const { data: user } = useCurrentUser()
  const myProfile = useMyProfile(Boolean(user))

  if (user && myProfile.data?.id === listing.seller.id) {
    return (
      <Alert variant="info">
        {t('market.contact.ownListing')}{' '}
        <Link
          to="/messages?show=selling"
          className="text-primary font-medium underline underline-offset-4 hover:decoration-2"
        >
          {t('messages.title')}
        </Link>
      </Alert>
    )
  }
  if (user && !user.email_verified) {
    return <Alert variant="info">{t('market.contact.confirmEmail')}</Alert>
  }
  return (
    <div className="space-y-2">
      {/* Signed-out visitors sign in first and then land in the same chat. */}
      <Link
        to={`/messages/new/${listing.id}`}
        className={buttonVariants({ className: 'w-full sm:w-auto' })}
      >
        {t('market.contact.button')}
      </Link>
      <p className="text-muted-foreground text-xs">
        {t(user ? 'messages.privacy' : 'market.contact.signIn')}
      </p>
    </div>
  )
}
