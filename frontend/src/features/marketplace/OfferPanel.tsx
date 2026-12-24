import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input, Textarea } from '@/components/ui/input'
import { SubmitButton } from '@/components/ui/submit-button'
import { isPositiveDecimal } from '@/features/crops/api'
import { isValidAmount } from '@/features/finance/api'
import { toFormErrors } from '@/lib/errors'
import { formatKigaliDateTime, formatRWF } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  unitAmount,
  useMakeOffer,
  useOfferAction,
  type InquiryDetail,
  type Offer,
  type OfferStatus,
  type OrderDetail,
} from './api'

const OFFER_VARIANT: Record<OfferStatus, 'warning' | 'success' | 'outline' | 'destructive'> = {
  pending: 'warning',
  accepted: 'success',
  declined: 'destructive',
  countered: 'outline',
  withdrawn: 'outline',
}

/** Offers inside an inquiry: history, answer the open one, or propose new terms. */
export function OfferPanel({ inquiry }: { inquiry: InquiryDetail }) {
  const { t, i18n } = useTranslation()
  const unit = inquiry.listing.unit
  const closed = inquiry.status === 'closed'
  const listingOpen = inquiry.listing.status === 'published'
  const pending = inquiry.offers.find((o) => o.status === 'pending')

  return (
    <section
      aria-labelledby="offers-title"
      className="bg-card space-y-3 rounded-lg border p-4 shadow-sm"
    >
      <div>
        <h2 id="offers-title" className="font-bold">
          {t('market.offers.title')}
        </h2>
        <p className="text-muted-foreground text-sm">{t('market.offers.description')}</p>
        {listingOpen && (
          <p className="text-sm">
            {t('market.offers.available', {
              amount: unitAmount(inquiry.available_quantity, unit, t, i18n.language),
            })}
          </p>
        )}
      </div>
      {inquiry.offers.length > 0 && (
        <ol className="space-y-2" aria-label={t('market.offers.title')}>
          {inquiry.offers.map((offer) => (
            <OfferItem key={offer.id} offer={offer} inquiry={inquiry} />
          ))}
        </ol>
      )}
      {!closed && listingOpen && <OfferForm inquiry={inquiry} counter={Boolean(pending)} />}
    </section>
  )
}

function OfferItem({ offer, inquiry }: { offer: Offer; inquiry: InquiryDetail }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const act = useOfferAction()
  const errors = toFormErrors(act.error, t)
  const unit = inquiry.listing.unit
  const who = offer.from_me
    ? t('market.offers.fromYou')
    : t(offer.proposed_by === 'buyer' ? 'market.offers.fromBuyer' : 'market.offers.fromSeller')
  const total = formatRWF(offer.total_rwf, i18n.language)

  return (
    <li
      className={cn(
        'space-y-1 rounded-md border p-3 text-sm',
        offer.status === 'pending' && 'border-warning',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">
          {who}{' '}
          <span className="text-muted-foreground text-xs font-normal">
            · {formatKigaliDateTime(offer.created_at, i18n.language)}
          </span>
        </p>
        <Badge variant={OFFER_VARIANT[offer.status]}>{t(`offerStatuses.${offer.status}`)}</Badge>
      </div>
      <p className="tabular-nums">
        {t('market.offers.summary', {
          amount: unitAmount(offer.quantity, unit, t, i18n.language),
          price: formatRWF(offer.unit_price_rwf, i18n.language),
          total,
        })}
      </p>
      {offer.note && <p className="break-words whitespace-pre-line">{offer.note}</p>}
      {offer.order && (
        <Link
          to={`/market/orders/${offer.order}`}
          className="text-primary font-medium underline underline-offset-4 hover:decoration-2"
        >
          {t('market.offers.viewOrder', { id: offer.order })}
        </Link>
      )}
      {errors.form && <Alert variant="error">{errors.form}</Alert>}
      {offer.status === 'pending' && (
        <div className="flex flex-wrap gap-2 pt-1">
          {offer.can_respond && (
            <>
              <Button
                size="sm"
                disabled={act.isPending}
                onClick={() => {
                  if (!window.confirm(t('market.offers.acceptConfirm', { total }))) return
                  act.mutate(
                    { id: offer.id, action: 'accept' },
                    {
                      onSuccess: (order) => navigate(`/market/orders/${(order as OrderDetail).id}`),
                    },
                  )
                }}
              >
                {t('market.offers.accept')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={act.isPending}
                onClick={() => act.mutate({ id: offer.id, action: 'decline' })}
              >
                {t('market.offers.decline')}
              </Button>
            </>
          )}
          {offer.from_me && (
            <Button
              size="sm"
              variant="outline"
              disabled={act.isPending}
              onClick={() => act.mutate({ id: offer.id, action: 'withdraw' })}
            >
              {t('market.offers.withdraw')}
            </Button>
          )}
        </div>
      )}
    </li>
  )
}

function OfferForm({ inquiry, counter }: { inquiry: InquiryDetail; counter: boolean }) {
  const { t, i18n } = useTranslation()
  const make = useMakeOffer(inquiry.id)
  const unitLabel = t(`listingUnits.${inquiry.listing.unit}`)
  const [open, setOpen] = useState(false)
  const [quantity, setQuantity] = useState(
    inquiry.quantity_wanted ? String(Number(inquiry.quantity_wanted)) : '',
  )
  const [price, setPrice] = useState(String(Number(inquiry.listing.price_rwf)))
  const [note, setNote] = useState('')
  const [local, setLocal] = useState<Record<string, string>>({})
  const errors = toFormErrors(make.error, t)
  const err = (f: string) => local[f] ?? errors.fields[f]
  const available = Number(inquiry.available_quantity)
  const total =
    isPositiveDecimal(quantity) && isValidAmount(price) ? Number(quantity) * Number(price) : null

  if (!open) {
    return (
      <Button variant={counter ? 'outline' : 'default'} onClick={() => setOpen(true)}>
        {t(counter ? 'market.offers.counter' : 'market.offers.make')}
      </Button>
    )
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const missing: Record<string, string> = {}
    if (!isPositiveDecimal(quantity)) missing.quantity = t('crops.form.quantityInvalid')
    else if (Number(quantity) > available)
      missing.quantity = t('market.offers.quantityTooHigh', {
        amount: unitAmount(inquiry.available_quantity, inquiry.listing.unit, t, i18n.language),
      })
    if (!isValidAmount(price)) missing.unit_price_rwf = t('finance.form.amountInvalid')
    setLocal(missing)
    if (Object.keys(missing).length > 0) return
    make.mutate(
      { quantity: quantity.trim(), unit_price_rwf: price.trim(), note: note.trim() },
      {
        onSuccess: () => {
          setOpen(false)
          setNote('')
        },
      },
    )
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3 border-t pt-3">
      {errors.form && <Alert variant="error">{errors.form}</Alert>}
      {counter && (
        <p className="text-muted-foreground text-sm">{t('market.offers.replacesNote')}</p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('market.offers.quantity', { unit: unitLabel })} error={err('quantity')}>
          <Input
            inputMode="decimal"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value.replace(',', '.'))}
          />
        </Field>
        <Field
          label={t('market.offers.unitPrice', { unit: unitLabel })}
          error={err('unit_price_rwf')}
        >
          <Input
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value.replace(',', '.'))}
          />
        </Field>
      </div>
      <Field
        label={t('market.offers.note')}
        hint={t('market.offers.noteHint')}
        optional={t('common.optional')}
        error={err('note')}
      >
        <Textarea maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {total !== null && (
        <p className="font-medium tabular-nums">
          {t('market.offers.total', { total: formatRWF(total.toFixed(2), i18n.language) })}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <SubmitButton pending={make.isPending} pendingLabel={t('common.sending')}>
          {t('market.offers.send')}
        </SubmitButton>
        <Button variant="outline" onClick={() => setOpen(false)}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  )
}
