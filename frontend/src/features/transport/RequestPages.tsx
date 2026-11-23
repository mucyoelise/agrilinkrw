import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input, Select, Textarea } from '@/components/ui/input'
import { LoadingState } from '@/components/ui/spinner'
import { EmptyState, LoadError } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { useFarms } from '@/features/farms/api'
import { isValidAmount } from '@/features/finance/api'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'
import { formatCalendarDate, formatKigaliDateTime, formatRWF } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  useRequestChange,
  useTransportNotifications,
  useTransportRequest,
  useTransportRequests,
  type TransportRequestDetail,
} from './api'
import { NoTrackingNote } from './DirectoryPages'
import { StatusBadge } from './parts'

export function TransportRequestsPage() {
  const { t, i18n } = useTranslation()
  const [params, setParams] = useSearchParams()
  const role = params.get('role') === 'provider' ? 'provider' : 'requester'
  const requests = useTransportRequests(role)
  const counts = useTransportNotifications(true).data

  return (
    <div className="space-y-5">
      <div>
        <Link
          to="/transport"
          className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
        >
          ← {t('transport.title')}
        </Link>
        <h1 className="mt-1 text-2xl font-bold">{t('transport.requests.title')}</h1>
      </div>
      <div
        role="tablist"
        aria-label={t('transport.requests.title')}
        className="bg-muted flex w-fit rounded-md p-1"
      >
        {(['requester', 'provider'] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={role === value}
            onClick={() =>
              setParams(value === 'requester' ? {} : { role: value }, { replace: true })
            }
            className={cn(
              'min-h-9 rounded px-3 text-sm font-medium',
              role === value ? 'bg-card shadow-sm' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {t(value === 'requester' ? 'transport.requests.mine' : 'transport.requests.jobs')}
            {(counts?.[value] ?? 0) > 0 && (
              <span className="bg-primary text-primary-foreground ml-2 rounded-full px-1.5 text-xs">
                {counts?.[value]} <span className="sr-only">{t('market.orders.needsAction')}</span>
              </span>
            )}
          </button>
        ))}
      </div>
      {requests.isPending && <LoadingState label={t('common.loading')} />}
      {requests.isError && <LoadError onRetry={() => void requests.refetch()} />}
      {requests.data?.count === 0 && (
        <EmptyState
          title={t(`transport.requests.empty.${role}.title`)}
          body={t(`transport.requests.empty.${role}.body`)}
        />
      )}
      {requests.data && requests.data.count > 0 && (
        <ul className="bg-card divide-y rounded-lg border shadow-sm">
          {requests.data.results.map((r) => (
            <li key={r.id}>
              <Link
                to={`/transport/requests/${r.id}`}
                className="hover:bg-accent/40 flex flex-wrap items-center gap-3 p-3"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'size-2.5 shrink-0 rounded-full',
                    r.needs_action ? 'bg-primary' : 'bg-transparent',
                  )}
                />
                <div className="min-w-0 flex-1 basis-48">
                  <p className={cn('break-words', r.needs_action && 'font-semibold')}>
                    {t('transport.requests.route', {
                      from: r.pickup_district.name,
                      to: r.dropoff_district.name,
                    })}
                    {r.needs_action && (
                      <>
                        {' '}
                        <span className="sr-only">({t('market.orders.needsAction')})</span>
                      </>
                    )}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {r.counterpart} · {formatCalendarDate(r.preferred_date, i18n.language)}
                    {r.quote_rwf && ` · ${formatRWF(r.quote_rwf, i18n.language)}`}
                  </p>
                </div>
                <StatusBadge status={r.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <NoTrackingNote />
    </div>
  )
}

export function TransportRequestPage() {
  const { t, i18n } = useTranslation()
  const id = Number(useParams().requestId)
  const req = useTransportRequest(id)
  const change = useRequestChange(id)
  const [form, setForm] = useState<'quote' | 'decline' | 'cancel' | null>(null)
  const errors = toFormErrors(change.error, t)

  if (req.isPending) return <LoadingState label={t('common.loading')} />
  if (req.isError) {
    return isApiError(req.error, 404) ? (
      <Alert variant="error">{t('transport.requests.notFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void req.refetch()} />
    )
  }
  const data = req.data
  const can = (a: string) => data.actions.includes(a as never)
  const provider = data.role === 'provider'

  function confirmThen(message: string, run: () => void) {
    if (window.confirm(message)) run()
  }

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
          <StatusBadge status={data.status} />
        </div>
        <p className="text-muted-foreground text-sm">
          {provider
            ? t('transport.requests.from', { name: data.counterpart })
            : t('transport.requests.with', { name: data.counterpart })}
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
      {errors.form && <Alert variant="error">{errors.form}</Alert>}

      {!form && (
        <div className="flex flex-wrap gap-2">
          {can('quote') && (
            <Button onClick={() => setForm('quote')}>
              {t(data.quote_rwf ? 'transport.actions.requote' : 'transport.actions.quote')}
            </Button>
          )}
          {can('accept') && (
            <Button
              disabled={change.isPending}
              onClick={() =>
                confirmThen(
                  t('transport.actions.acceptConfirm', {
                    price: formatRWF(data.quote_rwf ?? '0', i18n.language),
                  }),
                  () => change.mutate({ action: 'accept' }),
                )
              }
            >
              {t('transport.actions.accept')}
            </Button>
          )}
          {can('pickup') && (
            <Button
              disabled={change.isPending}
              onClick={() =>
                confirmThen(t('transport.actions.pickupConfirm'), () =>
                  change.mutate({ action: 'pickup' }),
                )
              }
            >
              {t('transport.actions.pickup')}
            </Button>
          )}
          {can('deliver') && (
            <Button
              disabled={change.isPending}
              onClick={() =>
                confirmThen(t('transport.actions.deliverConfirm'), () =>
                  change.mutate({ action: 'deliver' }),
                )
              }
            >
              {t('transport.actions.deliver')}
            </Button>
          )}
          {can('decline') && (
            <Button variant="outline" onClick={() => setForm('decline')}>
              {t('transport.actions.decline')}
            </Button>
          )}
          {can('cancel') && (
            <Button variant="outline" onClick={() => setForm('cancel')}>
              {t('transport.actions.cancel')}
            </Button>
          )}
        </div>
      )}
      {form === 'quote' && <QuoteForm request={data} onDone={() => setForm(null)} />}
      {(form === 'decline' || form === 'cancel') && (
        <ReasonForm requestId={data.id} action={form} onDone={() => setForm(null)} />
      )}

      <FinanceBox request={data} />

      <section aria-labelledby="history-title" className="space-y-2">
        <h2 id="history-title" className="font-semibold">
          {t('market.orders.history')}
        </h2>
        <ol className="bg-card divide-y rounded-lg border text-sm">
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

function QuoteForm({ request, onDone }: { request: TransportRequestDetail; onDone: () => void }) {
  const { t } = useTranslation()
  const change = useRequestChange(request.id)
  const [price, setPrice] = useState(request.quote_rwf ? String(Number(request.quote_rwf)) : '')
  const [note, setNote] = useState(request.quote_note)
  const [local, setLocal] = useState<string | undefined>()
  const errors = toFormErrors(change.error, t)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!isValidAmount(price)) {
      setLocal(t('finance.form.amountInvalid'))
      return
    }
    change.mutate(
      { action: 'quote', price_rwf: price.trim(), note: note.trim() },
      { onSuccess: onDone },
    )
  }

  return (
    <form onSubmit={submit} noValidate className="bg-card space-y-3 rounded-lg border p-4">
      {errors.form && <Alert variant="error">{errors.form}</Alert>}
      <Field label={t('transport.actions.price')} error={local ?? errors.fields.price_rwf}>
        <Input
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value.replace(',', '.'))}
        />
      </Field>
      <Field
        label={t('transport.actions.quoteNote')}
        hint={t('transport.actions.quoteNoteHint')}
        optional={t('common.optional')}
      >
        <Textarea maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <SubmitButton pending={change.isPending} pendingLabel={t('common.sending')}>
          {t('transport.actions.sendQuote')}
        </SubmitButton>
        <Button variant="outline" onClick={onDone}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  )
}

function ReasonForm({
  requestId,
  action,
  onDone,
}: {
  requestId: number
  action: 'decline' | 'cancel'
  onDone: () => void
}) {
  const { t } = useTranslation()
  const change = useRequestChange(requestId)
  const [reason, setReason] = useState('')
  const [local, setLocal] = useState<string | undefined>()
  const errors = toFormErrors(change.error, t)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (reason.trim().length < 3) {
      setLocal(t('errors.required'))
      return
    }
    change.mutate({ action, reason: reason.trim() }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={submit} noValidate className="bg-card space-y-3 rounded-lg border p-4">
      {errors.form && <Alert variant="error">{errors.form}</Alert>}
      <Field
        label={t('transport.actions.reason')}
        hint={t('transport.actions.reasonHint')}
        error={local ?? errors.fields.reason}
      >
        <Textarea maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <SubmitButton pending={change.isPending} pendingLabel={t('common.saving')}>
          {t(action === 'decline' ? 'transport.actions.decline' : 'transport.actions.cancelSubmit')}
        </SubmitButton>
        <Button variant="outline" onClick={onDone}>
          {t('transport.actions.keep')}
        </Button>
      </div>
    </form>
  )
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
    <section aria-labelledby="finance-title" className="bg-card space-y-3 rounded-lg border p-4">
      <h2 id="finance-title" className="font-semibold">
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
        <LoadingState label={t('common.loading')} />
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
