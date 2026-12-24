import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Field } from '@/components/ui/field'
import { Input, Textarea } from '@/components/ui/input'
import { LoadingState } from '@/components/ui/loading'
import { LoadError } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { useCurrentUser } from '@/features/auth/api'
import { RoleNeeded } from '@/features/auth/RoleNeeded'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'

import {
  VEHICLE_TYPES,
  useMyProvider,
  useSaveProvider,
  type MyProvider,
  type VehicleType,
} from './api'
import { NoTrackingNote } from './DirectoryPages'
import { DistrictChecklist, DistrictSelect, TransportBackLink } from './parts'

export function ProviderProfilePage() {
  const { t } = useTranslation()
  const { data: user } = useCurrentUser()
  const mine = useMyProvider()

  if (mine.isPending) return <LoadingState shape="form" label={t('common.loading')} />
  const missing = mine.isError && isApiError(mine.error, 404)
  if (mine.isError && !missing) return <LoadError onRetry={() => void mine.refetch()} />

  return (
    <div className="max-w-3xl space-y-5">
      <TransportBackLink />
      <div>
        <h1 className="text-2xl font-bold">{t('transport.profile.title')}</h1>
        <p className="text-muted-foreground text-sm">{t('transport.profile.description')}</p>
      </div>
      {mine.data?.suspended && <Alert variant="error">{t('transport.profile.suspended')}</Alert>}
      {mine.data && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          {mine.data.review_status === 'reviewed' ? (
            <Badge variant="success">{t('market.reviewed')}</Badge>
          ) : (
            <span className="text-muted-foreground">{t('transport.profile.notReviewed')}</span>
          )}
          <Link
            to={`/transport/providers/${mine.data.id}`}
            className="text-primary underline underline-offset-4 hover:decoration-2"
          >
            {t('transport.profile.viewPublic')}
          </Link>
          <Link
            to="/transport/requests?role=provider"
            className="text-primary underline underline-offset-4 hover:decoration-2"
          >
            {t('transport.requests.jobs')}
          </Link>
        </p>
      )}
      {missing && !user?.roles.includes('transporter') ? (
        <RoleNeeded to="transport" />
      ) : missing && !user?.email_verified ? (
        <Alert variant="info">{t('transport.profile.confirmEmail')}</Alert>
      ) : (
        <ProviderForm key={mine.data?.id ?? 'new'} provider={mine.data} />
      )}
      <NoTrackingNote />
    </div>
  )
}

function ProviderForm({ provider }: { provider?: MyProvider }) {
  const { t } = useTranslation()
  const save = useSaveProvider(Boolean(provider))
  const [name, setName] = useState(provider?.business_name ?? '')
  const [description, setDescription] = useState(provider?.description ?? '')
  const [base, setBase] = useState<number | null>(provider?.base_district ?? null)
  const [served, setServed] = useState<number[]>(provider?.service_districts ?? [])
  const [vehicles, setVehicles] = useState<VehicleType[]>(provider?.vehicle_types ?? [])
  const [maxLoad, setMaxLoad] = useState(provider?.max_load_kg ? String(provider.max_load_kg) : '')
  const [accepting, setAccepting] = useState(provider?.accepting_requests ?? true)
  const [local, setLocal] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState(false)
  const errors = toFormErrors(save.error, t)
  const err = (f: string) => local[f] ?? errors.fields[f]

  function submit(event: FormEvent) {
    event.preventDefault()
    const missing: Record<string, string> = {}
    if (!name.trim()) missing.business_name = t('errors.required')
    if (!base) missing.base_district = t('errors.required')
    if (served.length === 0) missing.service_districts = t('transport.profile.serviceRequired')
    if (vehicles.length === 0) missing.vehicle_types = t('transport.profile.vehicleRequired')
    if (maxLoad && !(Number.isInteger(Number(maxLoad)) && Number(maxLoad) > 0))
      missing.max_load_kg = t('crops.form.quantityInvalid')
    setLocal(missing)
    setSaved(false)
    if (Object.keys(missing).length > 0 || !base) return
    save.mutate(
      {
        business_name: name.trim(),
        description: description.trim(),
        base_district: base,
        service_districts: served,
        vehicle_types: vehicles,
        max_load_kg: maxLoad ? Number(maxLoad) : null,
        accepting_requests: accepting,
      },
      { onSuccess: () => setSaved(true) },
    )
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="bg-card space-y-4 rounded-lg border p-4 shadow-sm"
    >
      {errors.form && <Alert variant="error">{errors.form}</Alert>}
      {saved && <Alert variant="success">{t('transport.profile.saved')}</Alert>}
      <Field label={t('transport.profile.name')} error={err('business_name')}>
        <Input maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field
        label={t('transport.profile.about')}
        hint={t('transport.profile.aboutHint')}
        optional={t('common.optional')}
      >
        <Textarea
          maxLength={1000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>
      {provider ? (
        <p className="text-sm">
          {t('transport.profile.baseDistrict')}:{' '}
          <span className="font-medium">{provider.base_district_name}</span>
        </p>
      ) : (
        <DistrictSelect
          label={t('transport.profile.baseDistrict')}
          value={base}
          onChange={(d) => {
            setBase(d)
            if (d && !served.includes(d)) setServed([...served, d])
          }}
          error={err('base_district')}
        />
      )}
      <DistrictChecklist value={served} onChange={setServed} error={err('service_districts')} />
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t('transport.profile.vehicles')}</legend>
        <div className="grid gap-1 sm:grid-cols-2">
          {VEHICLE_TYPES.map((v) => (
            <label key={v} className="flex min-h-8 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={vehicles.includes(v)}
                onChange={(e) =>
                  setVehicles(e.target.checked ? [...vehicles, v] : vehicles.filter((x) => x !== v))
                }
              />
              {t(`vehicleTypes.${v}`)}
            </label>
          ))}
        </div>
        {err('vehicle_types') && (
          <p className="text-destructive text-sm" role="alert">
            {err('vehicle_types')}
          </p>
        )}
      </fieldset>
      <Field
        label={t('transport.profile.maxLoad')}
        optional={t('common.optional')}
        error={err('max_load_kg')}
      >
        <Input inputMode="numeric" value={maxLoad} onChange={(e) => setMaxLoad(e.target.value)} />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={accepting}
          onChange={(e) => setAccepting(e.target.checked)}
        />
        {t('transport.profile.accepting')}
      </label>
      <SubmitButton pending={save.isPending} pendingLabel={t('common.saving')}>
        {provider ? t('common.saveChanges') : t('transport.profile.create')}
      </SubmitButton>
    </form>
  )
}
