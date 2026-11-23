import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Textarea } from '@/components/ui/input'
import { LoadingState } from '@/components/ui/spinner'
import { EmptyState, LoadError } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'
import { formatKigaliDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  unitAmount,
  useCloseInquiry,
  useInquiries,
  useInquiry,
  useNotifications,
  useSendMessage,
  type InquiryStatus,
} from './api'
import { OfferPanel } from './OfferPanel'
import { Price } from './parts'

const STATUS_VARIANT: Record<InquiryStatus, 'warning' | 'success' | 'outline'> = {
  open: 'warning',
  answered: 'success',
  closed: 'outline',
}

export function InquiriesPage() {
  const { t, i18n } = useTranslation()
  const [params, setParams] = useSearchParams()
  const role = params.get('role') === 'selling' ? 'selling' : 'buying'
  const inquiries = useInquiries(role)
  const counts = useNotifications(true)

  return (
    <div className="space-y-5">
      <div>
        <Link
          to="/market"
          className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
        >
          ← {t('market.title')}
        </Link>
        <h1 className="mt-1 text-2xl font-bold">{t('market.inquiries.title')}</h1>
        <p className="text-muted-foreground text-sm">{t('market.inquiries.description')}</p>
      </div>
      <div
        role="tablist"
        aria-label={t('market.inquiries.title')}
        className="bg-muted flex w-fit rounded-md p-1"
      >
        {(['buying', 'selling'] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={role === value}
            onClick={() => setParams(value === 'buying' ? {} : { role: value }, { replace: true })}
            className={cn(
              'min-h-9 rounded px-3 text-sm font-medium',
              role === value ? 'bg-card shadow-sm' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {t(`market.inquiries.${value}`)}
            {(counts.data?.[value] ?? 0) > 0 && (
              <span className="bg-primary text-primary-foreground ml-2 rounded-full px-1.5 text-xs">
                {counts.data?.[value]}{' '}
                <span className="sr-only">{t('market.inquiries.unread')}</span>
              </span>
            )}
          </button>
        ))}
      </div>
      {inquiries.isPending && <LoadingState label={t('common.loading')} />}
      {inquiries.isError && <LoadError onRetry={() => void inquiries.refetch()} />}
      {inquiries.data?.count === 0 && (
        <EmptyState
          title={t(`market.inquiries.empty.${role}.title`)}
          body={t(`market.inquiries.empty.${role}.body`)}
        />
      )}
      {inquiries.data && inquiries.data.count > 0 && (
        <ul className="bg-card divide-y rounded-lg border shadow-sm">
          {inquiries.data.results.map((inquiry) => (
            <li key={inquiry.id}>
              <Link
                to={`/market/inquiries/${inquiry.id}`}
                className="hover:bg-accent/40 flex flex-wrap items-center gap-3 p-3"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'size-2.5 shrink-0 rounded-full',
                    inquiry.unread ? 'bg-primary' : 'bg-transparent',
                  )}
                />
                <div className="min-w-0 flex-1 basis-48">
                  <p className={cn('break-words', inquiry.unread && 'font-semibold')}>
                    {inquiry.listing.title}
                    {inquiry.unread && (
                      <>
                        {' '}
                        <span className="sr-only">({t('market.inquiries.unread')})</span>
                      </>
                    )}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {inquiry.counterpart} ·{' '}
                    {formatKigaliDateTime(inquiry.last_message_at, i18n.language)}
                  </p>
                </div>
                <Badge variant={STATUS_VARIANT[inquiry.status]}>
                  {t(`inquiryStatuses.${inquiry.role}.${inquiry.status}`)}
                </Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function InquiryPage() {
  const { t, i18n } = useTranslation()
  const id = Number(useParams().inquiryId)
  const inquiry = useInquiry(id)
  const send = useSendMessage(id)
  const close = useCloseInquiry(id)
  const [message, setMessage] = useState('')
  const errors = toFormErrors(send.error ?? close.error, t)

  if (inquiry.isPending) return <LoadingState label={t('common.loading')} />
  if (inquiry.isError) {
    return isApiError(inquiry.error, 404) ? (
      <Alert variant="error">{t('market.inquiries.notFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void inquiry.refetch()} />
    )
  }
  const data = inquiry.data
  const closed = data.status === 'closed'

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!message.trim()) return
    send.mutate(message.trim(), { onSuccess: () => setMessage('') })
  }

  return (
    <div className="max-w-3xl space-y-5">
      <Link
        to={`/market/inquiries${data.role === 'seller' ? '?role=selling' : ''}`}
        className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
      >
        ← {t('market.inquiries.title')}
      </Link>
      <div className="bg-card space-y-1 rounded-lg border p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-semibold break-words">
            {data.listing.status === 'published' ? (
              <Link
                to={`/market/listings/${data.listing.id}`}
                className="underline underline-offset-4 hover:decoration-2"
              >
                {data.listing.title}
              </Link>
            ) : (
              data.listing.title
            )}
          </h1>
          <Badge variant={STATUS_VARIANT[data.status]}>
            {t(`inquiryStatuses.${data.role}.${data.status}`)}
          </Badge>
        </div>
        <p className="text-sm">
          <Price price={data.listing.price_rwf} unit={data.listing.unit} />
        </p>
        <p className="text-muted-foreground text-sm">
          {t(data.role === 'buyer' ? 'market.inquiries.withSeller' : 'market.inquiries.withBuyer', {
            name: data.counterpart,
          })}
          {data.quantity_wanted &&
            ` · ${t('market.inquiries.wants', { amount: unitAmount(data.quantity_wanted, data.listing.unit, t, i18n.language) })}`}
        </p>
      </div>

      <OfferPanel inquiry={data} />

      <ol className="space-y-3" aria-label={t('market.inquiries.messages')}>
        {data.messages.map((m) => (
          <li key={m.id} className={cn('flex', m.from_me ? 'justify-end' : 'justify-start')}>
            <div
              className={cn(
                'max-w-[85%] rounded-lg border px-3 py-2 text-sm',
                m.from_me ? 'bg-accent' : 'bg-card',
              )}
            >
              <p className="text-muted-foreground text-xs">
                {m.from_me ? t('market.inquiries.you') : m.sender} ·{' '}
                {formatKigaliDateTime(m.created_at, i18n.language)}
              </p>
              <p className="break-words whitespace-pre-line">{m.body}</p>
            </div>
          </li>
        ))}
      </ol>

      {errors.form && <Alert variant="error">{errors.form}</Alert>}
      {closed ? (
        <Alert variant="info">{t('market.inquiries.closedNote')}</Alert>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-3">
          <Field
            label={t('market.inquiries.reply')}
            hint={t('market.inquiries.replyHint')}
            error={errors.fields.message}
          >
            <Textarea
              maxLength={2000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <SubmitButton pending={send.isPending} pendingLabel={t('common.sending')}>
              {t('market.inquiries.send')}
            </SubmitButton>
            <Button
              variant="outline"
              disabled={close.isPending}
              onClick={() => {
                if (window.confirm(t('market.inquiries.closeConfirm'))) close.mutate()
              }}
            >
              {t('market.inquiries.close')}
            </Button>
          </div>
        </form>
      )}
      <p className="text-muted-foreground text-xs">{t('market.inquiries.noSaleNote')}</p>
    </div>
  )
}
