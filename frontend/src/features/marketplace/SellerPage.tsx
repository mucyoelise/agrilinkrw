import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { LoadingState } from '@/components/ui/loading'
import { EmptyState, LoadError } from '@/components/ui/states'
import { isApiError } from '@/lib/api'
import { formatCalendarDate } from '@/lib/format'

import { useListings, useSeller, placeLabel } from './api'
import { ListingCard, ReviewedBadge } from './parts'

export function SellerPage() {
  const { t, i18n } = useTranslation()
  const id = Number(useParams().sellerId)
  const seller = useSeller(id)
  const listings = useListings({ seller: id })

  if (seller.isPending) return <LoadingState shape="detail" label={t('common.loading')} />
  if (seller.isError) {
    return isApiError(seller.error, 404) ? (
      <Alert variant="error">{t('market.sellerNotFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void seller.refetch()} />
    )
  }
  const s = seller.data

  return (
    <div className="space-y-6">
      <Link
        to="/market"
        className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
      >
        ← {t('market.back')}
      </Link>
      <section className="bg-card space-y-2 rounded-lg border p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold break-words">{s.shop_name}</h1>
          <ReviewedBadge reviewed={s.reviewed} />
        </div>
        <p className="text-muted-foreground text-sm">
          {t(`sellerTypes.${s.seller_type}`)} · {placeLabel(s.location)} ·{' '}
          {t('market.memberSince', {
            date: formatCalendarDate(s.member_since, i18n.language, {
              month: 'long',
              year: 'numeric',
            }),
          })}
        </p>
        {s.description && <p className="text-sm whitespace-pre-line">{s.description}</p>}
        <p className="text-muted-foreground text-xs">{t('market.contactViaInquiry')}</p>
      </section>
      <h2 className="text-lg font-bold">
        {t('market.sellerListings', { count: s.listing_count })}
      </h2>
      {listings.data?.count === 0 && <EmptyState title={t('market.sellerNoListings')} />}
      {listings.data && listings.data.count > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4">
          {listings.data.results.map((listing) => (
            <li key={listing.id}>
              <ListingCard listing={listing} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
