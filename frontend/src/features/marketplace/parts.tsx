import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { formatRWF } from '@/lib/format'
import { cn } from '@/lib/utils'

import { placeLabel, unitAmount, type Photo, type PublicListing } from './api'

/** "Reviewed by AgriLink" (never "verified" or anything implying a government check). */
export function ReviewedBadge({ reviewed }: { reviewed: boolean }) {
  const { t } = useTranslation()
  if (!reviewed) return null
  return (
    <Badge variant="success" title={t('market.reviewedHint')}>
      {t('market.reviewed')}
    </Badge>
  )
}

export function Price({ price, unit }: { price: string; unit: string }) {
  const { t, i18n } = useTranslation()
  return (
    <span className="text-primary font-extrabold tabular-nums">
      {formatRWF(price, i18n.language)}
      <span className="text-muted-foreground font-normal"> / {t(`listingUnits.${unit}`)}</span>
    </span>
  )
}

export function Quantity({ quantity, unit }: { quantity: string; unit: string }) {
  const { t, i18n } = useTranslation()
  if (Number(quantity) === 0) return <>{t('market.soldOut')}</>
  return <>{t('market.available', { amount: unitAmount(quantity, unit, t, i18n.language) })}</>
}

export function PhotoBox({
  photo,
  alt,
  className,
}: {
  photo?: Photo
  alt: string
  className?: string
}) {
  if (!photo) {
    return (
      <div
        aria-hidden="true"
        className={cn(
          'from-accent to-warning-soft flex items-center justify-center rounded-md bg-linear-135 text-5xl',
          className,
        )}
      >
        🌱
      </div>
    )
  }
  return (
    <img
      src={photo.url}
      alt={alt}
      width={photo.width}
      height={photo.height}
      loading="lazy"
      className={cn('bg-muted rounded-md object-cover', className)}
    />
  )
}

export function ListingCard({ listing, footer }: { listing: PublicListing; footer?: ReactNode }) {
  const { t } = useTranslation()
  return (
    <Link
      to={`/market/listings/${listing.id}`}
      className="bg-card hover:border-primary flex h-full flex-col overflow-hidden rounded-lg border shadow-sm transition-colors"
    >
      <PhotoBox photo={listing.photos[0]} alt="" className="aspect-[4/3] w-full rounded-none" />
      <div className="flex flex-1 flex-col gap-1 p-3">
        <p className="text-muted-foreground text-xs">
          {t(`listingCategories.${listing.category}`)}
        </p>
        <h3 className="font-bold break-words">{listing.title}</h3>
        <Price price={listing.price_rwf} unit={listing.unit} />
        <p className="text-muted-foreground text-xs">
          <Quantity quantity={listing.quantity} unit={listing.unit} /> ·{' '}
          {placeLabel(listing.location)}
        </p>
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-2 text-xs">
          <span className="font-medium">{listing.seller.shop_name}</span>
          <ReviewedBadge reviewed={listing.seller.reviewed} />
        </div>
        {footer}
      </div>
    </Link>
  )
}
