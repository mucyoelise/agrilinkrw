import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate, useParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { buttonVariants } from '@/components/ui/button-variants'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Field } from '@/components/ui/field'
import { Input, Textarea } from '@/components/ui/input'
import { LoadingState } from '@/components/ui/spinner'
import { LoadError } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { useCurrentUser } from '@/features/auth/api'
import { ApiError, isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'
import { formatCalendarDate } from '@/lib/format'

import { useListing, useMyProfile, useStartInquiry, type PublicListing, placeLabel } from './api'
import { PhotoBox, Price, Quantity, ReviewedBadge } from './parts'

export function ListingPage() {
  const { t } = useTranslation()
  const id = Number(useParams().listingId)
  const listing = useListing(id)
  if (listing.isPending) return <LoadingState label={t('common.loading')} />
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
          <InquiryBox listing={listing} />
        </div>
      </div>
      <p className="text-muted-foreground text-xs">{t('market.disclaimer')}</p>
    </div>
  )
}

function InquiryBox({ listing }: { listing: PublicListing }) {
  const { t } = useTranslation()
  const { data: user } = useCurrentUser()
  const location = useLocation()
  const navigate = useNavigate()
  const myProfile = useMyProfile(Boolean(user))
  const start = useStartInquiry(listing.id)
  const [message, setMessage] = useState('')
  const [quantity, setQuantity] = useState('')
  const [local, setLocal] = useState('')
  const errors = toFormErrors(start.error, t)
  const existingId =
    start.error instanceof ApiError && start.error.status === 400
      ? Number((start.error.body as { inquiry?: string[] })?.inquiry?.[0]) || null
      : null

  if (!user) {
    const next = encodeURIComponent(location.pathname)
    return (
      <Card>
        <CardContent className="space-y-3 pt-5 text-sm">
          <p>{t('market.inquiry.signIn')}</p>
          <div className="flex flex-wrap gap-2">
            <Link to={`/login?next=${next}`} className={buttonVariants({ size: 'sm' })}>
              {t('nav.signIn')}
            </Link>
            <Link to="/register" className={buttonVariants({ size: 'sm', variant: 'outline' })}>
              {t('home.ctaRegister')}
            </Link>
          </div>
        </CardContent>
      </Card>
    )
  }
  if (myProfile.data && myProfile.data.id === listing.seller.id) {
    return <Alert variant="info">{t('market.inquiry.ownListing')}</Alert>
  }
  if (!user.email_verified) {
    return <Alert variant="info">{t('market.inquiry.confirmEmail')}</Alert>
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!message.trim()) {
      setLocal(t('errors.required'))
      return
    }
    setLocal('')
    start.mutate(
      { message: message.trim(), quantity_wanted: quantity.trim() || null },
      { onSuccess: (inquiry) => navigate(`/market/inquiries/${inquiry.id}`) },
    )
  }

  return (
    <Card aria-labelledby="inquiry-title">
      <CardHeader>
        <CardTitle id="inquiry-title" className="text-base">
          {t('market.inquiry.title')}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} noValidate className="space-y-3">
          {existingId ? (
            <Alert variant="info">
              {t('market.inquiry.alreadyOpen')}{' '}
              <Link
                to={`/market/inquiries/${existingId}`}
                className="text-primary font-medium underline underline-offset-4 hover:decoration-2"
              >
                {t('market.inquiry.openIt')}
              </Link>
            </Alert>
          ) : (
            errors.form && <Alert variant="error">{errors.form}</Alert>
          )}
          <Field
            label={t('market.inquiry.message')}
            hint={t('market.inquiry.messageHint')}
            error={local || errors.fields.message}
          >
            <Textarea
              maxLength={2000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </Field>
          <Field
            label={t('market.inquiry.quantity', { unit: t(`listingUnits.${listing.unit}`) })}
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
          <SubmitButton pending={start.isPending} pendingLabel={t('common.sending')}>
            {t('market.inquiry.send')}
          </SubmitButton>
          <p className="text-muted-foreground text-xs">{t('market.inquiry.privacy')}</p>
        </form>
      </CardContent>
    </Card>
  )
}
