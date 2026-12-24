import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Select, Textarea } from '@/components/ui/input'
import { LoadingState } from '@/components/ui/loading'
import { EmptyState, LoadError } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { useFarms } from '@/features/farms/api'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'
import { formatCalendarDate, formatKigaliDateTime, formatRWF } from '@/lib/format'
import { cn } from '@/lib/utils'
import { OrderTransport } from '@/features/transport/OrderTransport'

import {
  unitAmount,
  useNotifications,
  useOrder,
  useOrderChange,
  useOrders,
  type OrderDetail,
  type OrderStatus,
} from './api'

const ORDER_VARIANT: Record<OrderStatus, 'warning' | 'success' | 'outline' | 'secondary'> = {
  confirmed: 'warning',
  fulfilled: 'secondary',
  completed: 'success',
  cancelled: 'outline',
}

export function OrdersPage() {
  const { t, i18n } = useTranslation()
  const [params, setParams] = useSearchParams()
  const role = params.get('role') === 'selling' ? 'selling' : 'buying'
  const orders = useOrders(role)
  const counts = useNotifications(true).data?.orders

  return (
    <div className="space-y-5">
      <div>
        <Link
          to="/market"
          className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
        >
          ← {t('market.title')}
        </Link>
        <h1 className="mt-1 text-2xl font-bold">{t('market.orders.title')}</h1>
        <p className="text-muted-foreground text-sm">{t('market.orders.description')}</p>
      </div>
      <div
        role="tablist"
        aria-label={t('market.orders.title')}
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
            {t(`market.orders.${value}`)}
            {(counts?.[value] ?? 0) > 0 && (
              <span className="bg-primary text-primary-foreground ml-2 rounded-full px-1.5 text-xs">
                {counts?.[value]} <span className="sr-only">{t('market.orders.needsAction')}</span>
              </span>
            )}
          </button>
        ))}
      </div>
      {orders.isPending && <LoadingState label={t('common.loading')} />}
      {orders.isError && <LoadError onRetry={() => void orders.refetch()} />}
      {orders.data?.count === 0 && (
        <EmptyState
          title={t(`market.orders.empty.${role}.title`)}
          body={t(`market.orders.empty.${role}.body`)}
        />
      )}
      {orders.data && orders.data.count > 0 && (
        <ul className="bg-card divide-y rounded-lg border shadow-sm">
          {orders.data.results.map((order) => (
            <li key={order.id}>
              <Link
                to={`/market/orders/${order.id}`}
                className="hover:bg-accent/40 flex flex-wrap items-center gap-3 p-3"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'size-2.5 shrink-0 rounded-full',
                    order.needs_action ? 'bg-primary' : 'bg-transparent',
                  )}
                />
                <div className="min-w-0 flex-1 basis-48">
                  <p className={cn('break-words', order.needs_action && 'font-semibold')}>
                    {t('market.orders.number', { id: order.id })} · {order.title}
                    {order.needs_action && (
                      <>
                        {' '}
                        <span className="sr-only">({t('market.orders.needsAction')})</span>
                      </>
                    )}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {order.counterpart} · {unitAmount(order.quantity, order.unit, t, i18n.language)}{' '}
                    · {formatRWF(order.total_rwf, i18n.language)}
                  </p>
                </div>
                <Badge variant={ORDER_VARIANT[order.status]}>
                  {t(`orderStatuses.${order.status}`)}
                </Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function OrderPage() {
  const { t, i18n } = useTranslation()
  const id = Number(useParams().orderId)
  const order = useOrder(id)
  const change = useOrderChange(id)
  const [cancelling, setCancelling] = useState(false)
  const errors = toFormErrors(change.error, t)

  if (order.isPending) return <LoadingState shape="detail" label={t('common.loading')} />
  if (order.isError) {
    return isApiError(order.error, 404) ? (
      <Alert variant="error">{t('market.orders.notFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void order.refetch()} />
    )
  }
  const data = order.data
  const can = (action: string) => data.actions.includes(action as never)
  const seller = data.role === 'seller'

  function confirmThen(message: string, run: () => void) {
    if (window.confirm(message)) run()
  }

  return (
    <div className="max-w-3xl space-y-5">
      <Link
        to={`/market/orders${seller ? '?role=selling' : ''}`}
        className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
      >
        ← {t('market.orders.title')}
      </Link>

      <div className="bg-card space-y-3 rounded-lg border p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-semibold break-words">
            {t('market.orders.number', { id: data.id })} · {data.title}
          </h1>
          <Badge variant={ORDER_VARIANT[data.status]}>{t(`orderStatuses.${data.status}`)}</Badge>
        </div>
        <p className="text-muted-foreground text-sm">
          {t(seller ? 'market.orders.withBuyer' : 'market.orders.withSeller', {
            name: data.counterpart,
          })}{' '}
          ·{' '}
          <Link
            to={`/messages/${data.inquiry}`}
            className="text-primary underline underline-offset-4 hover:decoration-2"
          >
            {t('market.orders.conversation')}
          </Link>
        </p>
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">{t('market.orders.quantity')}</dt>
            <dd className="font-medium">
              {unitAmount(data.quantity, data.unit, t, i18n.language)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t('market.orders.unitPrice')}</dt>
            <dd className="font-medium tabular-nums">
              {formatRWF(data.unit_price_rwf, i18n.language)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t('market.orders.total')}</dt>
            <dd className="text-base font-semibold tabular-nums">
              {formatRWF(data.total_rwf, i18n.language)}
            </dd>
          </div>
        </dl>
        <div className="text-sm">
          <p className="text-muted-foreground">{t('market.orders.terms')}</p>
          <p className="break-words whitespace-pre-line">
            {data.terms || t('market.orders.noTerms')}
          </p>
        </div>
        <p className="text-sm">
          {data.paid_offline ? (
            <Badge variant="success">{t('market.orders.paidOffline')}</Badge>
          ) : (
            <span className="text-muted-foreground">{t('market.orders.notPaid')}</span>
          )}
        </p>
      </div>

      <NextStep order={data} />
      {errors.form && <Alert variant="error">{errors.form}</Alert>}

      {!cancelling && (
        <div className="flex flex-wrap gap-2">
          {can('fulfil') && (
            <Button
              disabled={change.isPending}
              onClick={() =>
                confirmThen(t('market.orders.fulfilConfirm'), () =>
                  change.mutate({ action: 'fulfil' }),
                )
              }
            >
              {t('market.orders.fulfil')}
            </Button>
          )}
          {can('complete') && (
            <Button
              disabled={change.isPending}
              onClick={() =>
                confirmThen(t('market.orders.completeConfirm'), () =>
                  change.mutate({ action: 'complete' }),
                )
              }
            >
              {t('market.orders.complete')}
            </Button>
          )}
          {(can('mark_paid') || can('unmark_paid')) && (
            <Button
              variant="outline"
              disabled={change.isPending}
              onClick={() => change.mutate({ action: 'paid', paid: can('mark_paid') })}
            >
              {t(can('mark_paid') ? 'market.orders.markPaid' : 'market.orders.unmarkPaid')}
            </Button>
          )}
          {can('cancel') && (
            <Button variant="outline" onClick={() => setCancelling(true)}>
              {t('market.orders.cancel')}
            </Button>
          )}
        </div>
      )}
      {data.status === 'confirmed' && data.paid_offline && (
        <p className="text-muted-foreground text-sm">{t('market.orders.cancelPaidNote')}</p>
      )}
      {cancelling && <CancelForm orderId={data.id} onDone={() => setCancelling(false)} />}

      <OrderTransport order={data} />
      <FinanceSection order={data} />

      <section aria-labelledby="history-title" className="space-y-2">
        <h2 id="history-title" className="font-bold">
          {t('market.orders.history')}
        </h2>
        <ol className="bg-card divide-y rounded-lg border text-sm shadow-sm">
          {data.events.map((event) => (
            <li key={event.id} className="flex flex-wrap justify-between gap-2 p-3">
              <span>
                <span className="font-medium">{t(`orderEventBy.${event.by}`)}</span>:{' '}
                {t(`orderEvents.${event.event}`)}
                {event.event === 'cancelled' && event.note && ` (${event.note})`}
              </span>
              <span className="text-muted-foreground text-xs">
                {formatKigaliDateTime(event.created_at, i18n.language)}
              </span>
            </li>
          ))}
        </ol>
      </section>
      <p className="text-muted-foreground text-xs">{t('market.orders.noPaymentNote')}</p>
    </div>
  )
}

function NextStep({ order }: { order: OrderDetail }) {
  const { t } = useTranslation()
  const seller = order.role === 'seller'
  let key: string | null = null
  if (order.status === 'confirmed') key = seller ? 'handOverNow' : 'awaitingSeller'
  if (order.status === 'fulfilled') key = seller ? 'awaitingBuyer' : 'confirmNow'
  if (order.status === 'cancelled') {
    return (
      <Alert variant="info">
        {t('market.orders.cancelledNote', { reason: order.cancel_reason })}
      </Alert>
    )
  }
  if (!key) return null
  return (
    <Alert variant={order.needs_action ? 'warning' : 'info'}>{t(`market.orders.${key}`)}</Alert>
  )
}

function CancelForm({ orderId, onDone }: { orderId: number; onDone: () => void }) {
  const { t } = useTranslation()
  const change = useOrderChange(orderId)
  const [reason, setReason] = useState('')
  const [local, setLocal] = useState<string | undefined>()
  const errors = toFormErrors(change.error, t)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (reason.trim().length < 3) {
      setLocal(t('errors.required'))
      return
    }
    change.mutate({ action: 'cancel', reason: reason.trim() }, { onSuccess: onDone })
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="bg-card space-y-3 rounded-lg border p-4 shadow-sm"
    >
      {errors.form && <Alert variant="error">{errors.form}</Alert>}
      <Field
        label={t('market.orders.cancelReason')}
        hint={t('market.orders.cancelHint')}
        error={local ?? errors.fields.reason}
      >
        <Textarea maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <SubmitButton pending={change.isPending} pendingLabel={t('common.saving')}>
          {t('market.orders.cancelSubmit')}
        </SubmitButton>
        <Button variant="outline" onClick={onDone}>
          {t('market.orders.keep')}
        </Button>
      </div>
    </form>
  )
}

/** Optional: record a completed order in one of the user's own farms (owner/manager). */
function FinanceSection({ order }: { order: OrderDetail }) {
  const { t, i18n } = useTranslation()
  const farms = useFarms()
  const change = useOrderChange(order.id)
  const editable = (farms.data?.results ?? []).filter(
    (f) => f.my_role === 'owner' || f.my_role === 'manager',
  )
  const [farm, setFarm] = useState<number | ''>('')
  const errors = toFormErrors(change.error, t)
  const chosen = farm || editable[0]?.id
  if (order.status === 'cancelled') return null

  return (
    <section
      aria-labelledby="finance-title"
      className="bg-card space-y-3 rounded-lg border p-4 shadow-sm"
    >
      <h2 id="finance-title" className="font-bold">
        {t('market.orders.finance.title')}
      </h2>
      {order.status !== 'completed' ? (
        <p className="text-muted-foreground text-sm">{t('market.orders.finance.afterComplete')}</p>
      ) : order.finance ? (
        <div className="space-y-2 text-sm">
          <p>
            {t('market.orders.finance.posted', {
              farm: order.finance.farm_name,
              date: formatCalendarDate(order.finance.date, i18n.language),
              amount: formatRWF(order.finance.amount_rwf, i18n.language),
            })}
          </p>
          <div className="flex flex-wrap gap-2">
            <Link
              to={`/farms/${order.finance.farm_id}/finance`}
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
              order.role === 'seller'
                ? 'market.orders.finance.income'
                : 'market.orders.finance.expense',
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
