import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'

import { BackLink } from '@/components/ui/back-link'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button-variants'
import { Field } from '@/components/ui/field'
import { Input, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { LoadingState } from '@/components/ui/loading'
import { EmptyState, LoadError } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { useCurrentUser } from '@/features/auth/api'
import { useAreas } from '@/features/farms/api'
import { useOrder, useOrders, unitAmount, type OrderDetail } from '@/features/marketplace/api'
import { serverName } from '@/i18n/serverNames'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'
import { kigaliToday } from '@/lib/format'

import {
  VEHICLE_TYPES,
  useCreateRequest,
  useMyProvider,
  useProvider,
  useProviders,
  type PublicProvider,
} from './api'
import { DistrictSelect } from './parts'

/** Shown on every transport page: status is what the provider records, not live tracking. */
export function NoTrackingNote() {
  const { t } = useTranslation()
  return <p className="text-muted-foreground text-xs">{t('transport.noTracking')}</p>
}

export function TransportPage() {
  const { t } = useTranslation()
  const { data: user } = useCurrentUser()
  const [params, setParams] = useSearchParams()
  const province = Number(params.get('province')) || null
  const district = Number(params.get('district')) || undefined
  const vehicle = params.get('vehicle') ?? ''
  const orderId = Number(params.get('order')) || undefined
  const providers = useProviders({ district, vehicle: vehicle || undefined })
  const provinces = useAreas(null, 'province')
  const districts = useAreas(province)

  function update(next: Record<string, string | null>) {
    const merged = new URLSearchParams(params)
    for (const [k, v] of Object.entries(next)) {
      if (v) merged.set(k, v)
      else merged.delete(k)
    }
    setParams(merged, { replace: true })
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('transport.title')}</h1>
          <p className="text-muted-foreground text-sm">{t('transport.description')}</p>
        </div>
        {user && (
          <div className="flex flex-wrap gap-2">
            <Link to="/transport/requests" className={buttonVariants({ variant: 'outline' })}>
              {t('transport.requests.title')}
            </Link>
            {!user.roles.includes('transporter') && (
              <Link to="/transport/provider" className={buttonVariants({ variant: 'outline' })}>
                {t('transport.offer')}
              </Link>
            )}
          </div>
        )}
        {!user && (
          <Link to="/register?role=transporter" className={buttonVariants({ variant: 'outline' })}>
            {t('transport.company.register')}
          </Link>
        )}
      </div>
      {user && orderId && (
        <Alert variant="info">
          {t('transport.choose.banner', { id: orderId })}{' '}
          <Link
            to={`/market/orders/${orderId}`}
            className="font-medium underline underline-offset-4 hover:decoration-2"
          >
            {t('transport.choose.back')}
          </Link>
        </Alert>
      )}
      <div className="bg-card grid gap-3 rounded-lg border p-3 shadow-sm sm:grid-cols-3">
        <label className="space-y-1 text-sm">
          <span className="text-muted-foreground">{t('location.province')}</span>
          <Select
            value={province ?? ''}
            onChange={(e) => update({ province: e.target.value || null, district: null })}
          >
            <option value="">{t('transport.filters.anywhere')}</option>
            {(provinces.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {serverName(p.name)}
              </option>
            ))}
          </Select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-muted-foreground">{t('transport.filters.serves')}</span>
          <Select
            value={district ?? ''}
            disabled={!province}
            onChange={(e) => update({ district: e.target.value || null })}
          >
            <option value="">{t('transport.filters.anyDistrict')}</option>
            {(districts.data ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-muted-foreground">{t('transport.filters.vehicle')}</span>
          <Select value={vehicle} onChange={(e) => update({ vehicle: e.target.value || null })}>
            <option value="">{t('transport.filters.anyVehicle')}</option>
            {VEHICLE_TYPES.map((v) => (
              <option key={v} value={v}>
                {t(`vehicleTypes.${v}`)}
              </option>
            ))}
          </Select>
        </label>
      </div>
      {providers.isPending && <LoadingState label={t('common.loading')} />}
      {providers.isError && <LoadError onRetry={() => void providers.refetch()} />}
      {providers.data?.count === 0 && (
        <EmptyState title={t('transport.empty.title')} body={t('transport.empty.body')} />
      )}
      {providers.data && providers.data.count > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {providers.data.results.map((p) => (
            <li key={p.id}>
              <ProviderCard provider={p} orderId={orderId} />
            </li>
          ))}
        </ul>
      )}
      <NoTrackingNote />
    </div>
  )
}

function ProviderCard({ provider, orderId }: { provider: PublicProvider; orderId?: number }) {
  const { t } = useTranslation()
  return (
    <Link
      to={`/transport/providers/${provider.id}${orderId ? `?order=${orderId}` : ''}`}
      className="bg-card hover:bg-accent/40 block h-full space-y-1 rounded-lg border p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{provider.business_name}</span>
        {provider.reviewed && <Badge variant="success">{t('market.reviewed')}</Badge>}
        {!provider.accepting_requests && (
          <Badge variant="outline">{t('transport.notAccepting')}</Badge>
        )}
      </div>
      <p className="text-muted-foreground text-sm">
        {provider.vehicle_types.map((v) => t(`vehicleTypes.${v}`)).join(', ')}
      </p>
      <p className="text-sm">
        {t('transport.servesCount', { count: provider.service_districts.length })} ·{' '}
        {t('transport.basedIn', { district: provider.base_district.name })}
      </p>
      <p className="text-muted-foreground text-sm">
        {provider.max_load_kg !== null && (
          <>{t('transport.upTo', { value: provider.max_load_kg.toLocaleString() })} · </>
        )}
        {t('transport.completedJobs', { count: provider.completed_jobs })}
      </p>
    </Link>
  )
}

export function ProviderPage() {
  const { t } = useTranslation()
  const id = Number(useParams().providerId)
  const order = Number(useSearchParams()[0].get('order')) || undefined
  const provider = useProvider(id)

  if (provider.isPending) return <LoadingState shape="detail" label={t('common.loading')} />
  if (provider.isError) {
    return isApiError(provider.error, 404) ? (
      <Alert variant="error">{t('transport.providerNotFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void provider.refetch()} />
    )
  }
  const p = provider.data
  return (
    <div className="max-w-3xl space-y-5">
      <BackLink to={`/transport${order ? `?order=${order}` : ''}`}>{t('transport.title')}</BackLink>
      <div className="bg-card space-y-2 rounded-lg border p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold">{p.business_name}</h1>
          {p.reviewed && (
            <Badge variant="success" title={t('market.reviewedHint')}>
              {t('market.reviewed')}
            </Badge>
          )}
        </div>
        {p.description && <p className="text-sm whitespace-pre-line">{p.description}</p>}
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">{t('transport.profile.vehicles')}</dt>
            <dd>{p.vehicle_types.map((v) => t(`vehicleTypes.${v}`)).join(', ')}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t('transport.profile.maxLoad')}</dt>
            <dd>{p.max_load_kg ? `${p.max_load_kg.toLocaleString()} kg` : '—'}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t('transport.deliveries')}</dt>
            <dd>{t('transport.completedJobs', { count: p.completed_jobs })}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground">{t('transport.districtsServed')}</dt>
            <dd>{p.service_districts.map((d) => d.name).join(', ')}</dd>
          </div>
        </dl>
      </div>
      <ContactCompany provider={p} />
      <RequestBox provider={p} />
      <NoTrackingNote />
    </div>
  )
}

function ContactCompany({ provider }: { provider: PublicProvider }) {
  const { t } = useTranslation()
  const { data: user } = useCurrentUser()
  const mine = useMyProvider(Boolean(user))
  if (user && mine.data?.id === provider.id) return null
  return (
    <div className="space-y-2">
      {/* Signed-out visitors sign in first and then land in the same chat. */}
      <Link
        to={`/messages/transport/new/${provider.id}`}
        className={buttonVariants({ className: 'w-full sm:w-auto' })}
      >
        {t('messages.transport.contact')}
      </Link>
      <p className="text-muted-foreground text-xs">
        {t(user ? 'messages.transport.privacy' : 'market.contact.signIn')}
      </p>
    </div>
  )
}

function RequestBox({ provider }: { provider: PublicProvider }) {
  const { t } = useTranslation()
  const location = useLocation()
  const { data: user } = useCurrentUser()
  const mine = useMyProvider(Boolean(user))

  let body
  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search)
    body = (
      <div className="space-y-3 text-sm">
        <p>{t('transport.request.signIn')}</p>
        <Link to={`/login?next=${next}`} className={buttonVariants({ size: 'sm' })}>
          {t('nav.signIn')}
        </Link>
      </div>
    )
  } else if (mine.data?.id === provider.id) {
    body = <Alert variant="info">{t('transport.request.own')}</Alert>
  } else if (!user.email_verified) {
    body = <Alert variant="info">{t('transport.request.confirmEmail')}</Alert>
  } else if (!provider.accepting_requests) {
    body = <Alert variant="info">{t('transport.notAcceptingLong')}</Alert>
  } else {
    body = <OrderRequestForm provider={provider} />
  }
  return (
    <section
      aria-labelledby="request-title"
      className="bg-card space-y-3 rounded-lg border p-4 shadow-sm"
    >
      <h2 id="request-title" className="font-bold">
        {t('transport.request.title')}
      </h2>
      {body}
    </section>
  )
}

/** The request form; `?order=` fills in the pickup district and load from that sale or purchase. */
function OrderRequestForm({ provider }: { provider: PublicProvider }) {
  const { t } = useTranslation()
  const orderId = Number(useSearchParams()[0].get('order')) || 0
  const order = useOrder(orderId)
  if (orderId && order.isPending) return <LoadingState shape="lines" label={t('common.loading')} />
  const usable = order.data && order.data.status !== 'cancelled' ? order.data : undefined
  return <RequestForm provider={provider} forOrder={usable} />
}

function RequestForm({ provider, forOrder }: { provider: PublicProvider; forOrder?: OrderDetail }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const create = useCreateRequest(provider.id)
  const buying = useOrders('buying')
  const selling = useOrders('selling')
  const orders = [...(buying.data?.results ?? []), ...(selling.data?.results ?? [])].filter(
    (o) => o.status !== 'cancelled',
  )
  const [pickup, setPickup] = useState<number | null>(forOrder?.listing_district.id ?? null)
  const [pickupDetails, setPickupDetails] = useState('')
  const [dropoff, setDropoff] = useState<number | null>(null)
  const [dropoffDetails, setDropoffDetails] = useState('')
  const [date, setDate] = useState('')
  const [load, setLoad] = useState(
    forOrder
      ? `${forOrder.title}, ${unitAmount(forOrder.quantity, forOrder.unit, t, i18n.language)}`
      : '',
  )
  const [weight, setWeight] = useState(
    forOrder?.unit === 'kg' ? String(Number(forOrder.quantity)) : '',
  )
  const [order, setOrder] = useState(forOrder ? String(forOrder.id) : '')
  const [local, setLocal] = useState<Record<string, string>>({})
  const errors = toFormErrors(create.error, t)
  const err = (f: string) => local[f] ?? errors.fields[f]
  const today = kigaliToday()

  function submit(event: FormEvent) {
    event.preventDefault()
    const missing: Record<string, string> = {}
    if (!pickup) missing.pickup_district = t('errors.required')
    if (!dropoff) missing.dropoff_district = t('errors.required')
    if (!date) missing.preferred_date = t('errors.required')
    else if (date < today) missing.preferred_date = t('transport.request.dateInPast')
    if (!load.trim()) missing.load_description = t('errors.required')
    if (weight && !(Number(weight) > 0)) missing.load_weight_kg = t('crops.form.quantityInvalid')
    setLocal(missing)
    if (Object.keys(missing).length > 0 || !pickup || !dropoff) return
    create.mutate(
      {
        pickup_district: pickup,
        pickup_details: pickupDetails.trim(),
        dropoff_district: dropoff,
        dropoff_details: dropoffDetails.trim(),
        preferred_date: date,
        load_description: load.trim(),
        load_weight_kg: weight || null,
        order: Number(order) || null,
      },
      { onSuccess: (req) => navigate(`/transport/requests/${req.id}`) },
    )
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {errors.form && <Alert variant="error">{errors.form}</Alert>}
      <p className="text-muted-foreground text-sm">{t('transport.request.servedHint')}</p>
      <DistrictSelect
        label={t('transport.request.pickup')}
        initialProvince={forOrder?.listing_district.province}
        value={pickup}
        onChange={setPickup}
        error={err('pickup_district')}
      />
      <Field
        label={t('transport.request.pickupDetails')}
        hint={t('transport.request.detailsHint')}
        optional={t('common.optional')}
      >
        <Input
          maxLength={200}
          value={pickupDetails}
          onChange={(e) => setPickupDetails(e.target.value)}
        />
      </Field>
      <DistrictSelect
        label={t('transport.request.dropoff')}
        value={dropoff}
        onChange={setDropoff}
        error={err('dropoff_district')}
      />
      <Field label={t('transport.request.dropoffDetails')} optional={t('common.optional')}>
        <Input
          maxLength={200}
          value={dropoffDetails}
          onChange={(e) => setDropoffDetails(e.target.value)}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('transport.request.date')} error={err('preferred_date')}>
          <Input type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field
          label={t('transport.request.weight')}
          optional={t('common.optional')}
          error={err('load_weight_kg')}
        >
          <Input
            inputMode="decimal"
            value={weight}
            onChange={(e) => setWeight(e.target.value.replace(',', '.'))}
          />
        </Field>
      </div>
      <Field label={t('transport.request.load')} error={err('load_description')}>
        <Textarea maxLength={300} value={load} onChange={(e) => setLoad(e.target.value)} />
      </Field>
      {orders.length > 0 && (
        <Field
          label={t('transport.request.order')}
          hint={t('transport.request.orderHint')}
          optional={t('common.optional')}
          error={err('order')}
        >
          <Select value={order} onChange={(e) => setOrder(e.target.value)}>
            <option value="">{t('transport.request.noOrder')}</option>
            {orders.map((o) => (
              <option key={o.id} value={o.id}>
                {t('market.orders.number', { id: o.id })} · {o.title}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <SubmitButton pending={create.isPending} pendingLabel={t('common.sending')}>
        {t('transport.request.send')}
      </SubmitButton>
    </form>
  )
}
