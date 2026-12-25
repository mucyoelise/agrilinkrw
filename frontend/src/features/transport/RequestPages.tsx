import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Select } from '@/components/ui/input'
import { LoadingState } from '@/components/ui/loading'
import { EmptyState, LoadError } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { useFarms } from '@/features/farms/api'
import { usePortal } from '@/features/portals/portal'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'
import { formatCalendarDate, formatKigaliDateTime, formatRWF } from '@/lib/format'

import {
  useRequestChange,
  useTransportRequest,
  useTransportRequests,
  type TransportRequestDetail,
} from './api'
import { NoTrackingNote } from './DirectoryPages'
import { RequestActions } from './RequestActions'
import { RequestList, StatusBadge, TransportBackLink } from './parts'

export function TransportRequestsPage() {
  const { t } = useTranslation()
  // Jobs live in the transport company portal, my own requests in the user portal.
  const isCompany = usePortal().portal === 'transport'
  const role = isCompany ? 'provider' : 'requester'
  const requests = useTransportRequests(role)

  return (
    <div className="space-y-5">
      <div>
        <TransportBackLink />
        <h1 className="mt-1 text-2xl font-bold">
          {t(isCompany ? 'transport.company.nav.jobs' : 'transport.requests.title')}
        </h1>
      </div>
      {requests.isPending && <LoadingState label={t('common.loading')} />}
      {requests.isError && <LoadError onRetry={() => void requests.refetch()} />}
      {requests.data?.count === 0 && (
        <EmptyState
          title={t(`transport.requests.empty.${role}.title`)}
          body={t(`transport.requests.empty.${role}.body`)}
        />
      )}
      {requests.data && requests.data.count > 0 && <RequestList requests={requests.data.results} />}
      <NoTrackingNote />
    </div>
  )
}

export function TransportRequestPage() {
  const { t, i18n } = useTranslation()
  const id = Number(useParams().requestId)
  const req = useTransportRequest(id)

  if (req.isPending) return <LoadingState shape="detail" label={t('common.loading')} />
  if (req.isError) {
    return isApiError(req.error, 404) ? (
      <Alert variant="error">{t('transport.requests.notFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void req.refetch()} />
    )
  }
  const data = req.data
  const provider = data.role === 'provider'
  const chat =
    data.chat === null
      ? undefined
      : `/messages/transport/${data.chat}${provider ? '?role=provider' : ''}`

  return (
    <div className="max-w-3xl space-y-5">
      <Link
        to={`/transport/requests${provider ? '?role=provider' : ''}`}
        className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
      >
        ← {t('transport.requests.title')}
      </Link>
      <div className="bg-card space-y-3 rounded-lg border p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-semibold">
            {t('transport.requests.number', { id: data.id })} ·{' '}
            {t('transport.requests.route', {
              from: data.pickup_district.name,
              to: data.dropoff_district.name,
            })}
          </h1>
          <StatusBadge request={data} />
        </div>
        <p className="text-muted-foreground text-sm">
          {provider
            ? t('transport.requests.from', { name: data.counterpart })
            : t('transport.requests.with', { name: data.counterpart })}
          {/* While a quote is open, companies have a button for this below. */}
          {(!provider || (chat && !data.actions.includes('quote'))) && (
            <>
              {' · '}
              <Link
                to={chat ?? `/messages/transport/new/${data.provider.id}`}
                className="text-primary underline underline-offset-4 hover:decoration-2"
              >
                {t('messages.transport.open')}
              </Link>
            </>
          )}
          {data.order && (
            <>
              {' · '}
              <Link
                to={`/market/orders/${data.order.id}`}
                className="text-primary underline underline-offset-4 hover:decoration-2"
              >
                {t('market.orders.number', { id: data.order.id })} · {data.order.title}
              </Link>
            </>
          )}
        </p>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <Detail label={t('transport.request.pickup')}>
            {data.pickup_district.name}
            {data.pickup_details && ` · ${data.pickup_details}`}
          </Detail>
          <Detail label={t('transport.request.dropoff')}>
            {data.dropoff_district.name}
            {data.dropoff_details && ` · ${data.dropoff_details}`}
          </Detail>
          <Detail label={t('transport.request.date')}>
            {formatCalendarDate(data.preferred_date, i18n.language)}
          </Detail>
          <Detail label={t('transport.request.weight')}>
            {data.load_weight_kg ? `${Number(data.load_weight_kg).toLocaleString()} kg` : '—'}
          </Detail>
          <Detail label={t('transport.request.load')} wide>
            {data.load_description}
          </Detail>
          <Detail label={t('transport.requests.quote')} wide>
            {data.quote_rwf ? (
              <span className="font-semibold tabular-nums">
                {formatRWF(data.quote_rwf, i18n.language)}
              </span>
            ) : (
              t('transport.requests.noQuote')
            )}
            {data.quote_note && <span className="block">{data.quote_note}</span>}
          </Detail>
        </dl>
      </div>

      <NextStep request={data} />
      <RequestActions request={data} negotiateIn={chat} />

      <FinanceBox request={data} />

      <section aria-labelledby="history-title" className="space-y-2">
        <h2 id="history-title" className="font-bold">
          {t('market.orders.history')}
        </h2>
        <ol className="bg-card divide-y rounded-lg border text-sm shadow-sm">
          {data.events.map((e) => (
            <li key={e.id} className="flex flex-wrap justify-between gap-2 p-3">
              <span>
                <span className="font-medium">{t(`transportEventBy.${e.by}`)}</span>:{' '}
                {t(`transportEvents.${e.event}`)}
                {e.note && (e.event === 'declined' || e.event === 'cancelled') && ` (${e.note})`}
              </span>
              <span className="text-muted-foreground text-xs">
                {formatKigaliDateTime(e.created_at, i18n.language)}
              </span>
            </li>
          ))}
        </ol>
      </section>
      <NoTrackingNote />
    </div>
  )
}

function Detail({
  label,
  wide,
  children,
}: {
  label: string
  wide?: boolean
  children: React.ReactNode
}) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  )
}

function NextStep({ request }: { request: TransportRequestDetail }) {
  const { t } = useTranslation()
  const key = `transport.next.${request.role}.${request.status}`
  if (request.status === 'declined' || request.status === 'cancelled') {
    return (
      <Alert variant="info">
        {t(`transport.next.${request.status}`, { reason: request.close_reason })}
      </Alert>
    )
  }
  return <Alert variant={request.needs_action ? 'warning' : 'info'}>{t(key)}</Alert>
}

function FinanceBox({ request }: { request: TransportRequestDetail }) {
  const { t, i18n } = useTranslation()
  const farms = useFarms()
  const change = useRequestChange(request.id)
  const editable = (farms.data?.results ?? []).filter(
    (f) => f.my_role === 'owner' || f.my_role === 'manager',
  )
  const [farm, setFarm] = useState<number | ''>('')
  const errors = toFormErrors(change.error, t)
  const chosen = farm || editable[0]?.id
  if (request.status !== 'delivered') return null

  return (
    <section
      aria-labelledby="finance-title"
      className="bg-card space-y-3 rounded-lg border p-4 shadow-sm"
    >
      <h2 id="finance-title" className="font-bold">
        {t('market.orders.finance.title')}
      </h2>
      {request.finance ? (
        <div className="space-y-2 text-sm">
          <p>
            {t('market.orders.finance.posted', {
              farm: request.finance.farm_name,
              date: formatCalendarDate(request.finance.date, i18n.language),
              amount: formatRWF(request.finance.amount_rwf, i18n.language),
            })}
          </p>
          <div className="flex flex-wrap gap-2">
            <Link
              to={`/farms/${request.finance.farm_id}/finance`}
              className="text-primary font-medium underline underline-offset-4 hover:decoration-2"
            >
              {t('market.orders.finance.open')}
            </Link>
            <Button
              size="sm"
              variant="outline"
              disabled={change.isPending}
              onClick={() => {
                if (window.confirm(t('market.orders.finance.removeConfirm')))
                  change.mutate({ action: 'unfinance' })
              }}
            >
              {t('market.orders.finance.remove')}
            </Button>
          </div>
        </div>
      ) : farms.isPending ? (
        <LoadingState shape="lines" label={t('common.loading')} />
      ) : editable.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t('market.orders.finance.noFarms')}</p>
      ) : (
        <form
          noValidate
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (chosen) change.mutate({ action: 'finance', farm: chosen })
          }}
        >
          <p className="text-sm">
            {t(
              request.role === 'provider'
                ? 'transport.finance.income'
                : 'transport.finance.expense',
            )}{' '}
            <span className="text-muted-foreground">{t('market.orders.finance.optional')}</span>
          </p>
          {errors.form && <Alert variant="error">{errors.form}</Alert>}
          <Field label={t('market.orders.finance.farm')} error={errors.fields.farm}>
            <Select value={chosen ?? ''} onChange={(e) => setFarm(Number(e.target.value))}>
              {editable.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          </Field>
          <SubmitButton pending={change.isPending} pendingLabel={t('common.saving')}>
            {t('market.orders.finance.post')}
          </SubmitButton>
        </form>
      )}
    </section>
  )
}
