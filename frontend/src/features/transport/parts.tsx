import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { BackLink } from '@/components/ui/back-link'
import { Badge } from '@/components/ui/badge'
import { Field } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { useAreas } from '@/features/farms/api'
import { usePortal } from '@/features/portals/portal'
import { serverName } from '@/i18n/serverNames'

import { formatCalendarDate, formatRWF } from '@/lib/format'
import { cn } from '@/lib/utils'

import type { RequestStatus, TransportRequest } from './api'

const STATUS_VARIANT: Record<
  RequestStatus,
  'warning' | 'success' | 'outline' | 'secondary' | 'destructive'
> = {
  requested: 'warning',
  quoted: 'warning',
  scheduled: 'secondary',
  picked_up: 'secondary',
  delivered: 'success',
  declined: 'outline',
  cancelled: 'outline',
}

/** The status in the viewer's words: a company sent the quote its customer received. */
export function StatusBadge({ request }: { request: Pick<TransportRequest, 'status' | 'role'> }) {
  const { t } = useTranslation()
  const { status, role } = request
  const label = status === 'quoted' && role === 'provider' ? 'quote_sent' : status
  return <Badge variant={STATUS_VARIANT[status]}>{t(`transportStatuses.${label}`)}</Badge>
}

/** Province then district, for one district value. */
export function DistrictSelect({
  label,
  value,
  onChange,
  error,
  initialProvince = null,
}: {
  label: string
  value: number | null
  onChange: (district: number | null) => void
  error?: string
  initialProvince?: number | null
}) {
  const { t } = useTranslation()
  const [province, setProvince] = useState<number | null>(initialProvince)
  const provinces = useAreas(null, 'province')
  const districts = useAreas(province)
  return (
    <fieldset className="grid gap-3 sm:grid-cols-2">
      <legend className="mb-1 text-sm font-medium">{label}</legend>
      <Field label={t('location.province')}>
        <Select
          value={province ?? ''}
          onChange={(e) => {
            setProvince(Number(e.target.value) || null)
            onChange(null)
          }}
        >
          <option value="">{t('common.choose')}</option>
          {(provinces.data ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {serverName(p.name)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('location.district')} error={error}>
        <Select
          value={value ?? ''}
          disabled={!province}
          onChange={(e) => onChange(Number(e.target.value) || null)}
        >
          <option value="">{t('common.choose')}</option>
          {(districts.data ?? []).map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
      </Field>
    </fieldset>
  )
}

/** Checkbox list of all districts, grouped by province. */
export function DistrictChecklist({
  value,
  onChange,
  error,
}: {
  value: number[]
  onChange: (districts: number[]) => void
  error?: string
}) {
  const { t } = useTranslation()
  const provinces = useAreas(null, 'province')
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{t('transport.profile.serviceDistricts')}</legend>
      <p className="text-muted-foreground text-xs">{t('transport.profile.serviceHint')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {(provinces.data ?? []).map((p) => (
          <ProvinceGroup
            key={p.id}
            provinceId={p.id}
            name={serverName(p.name)}
            value={value}
            onChange={onChange}
          />
        ))}
      </div>
      {error && (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  )
}

function ProvinceGroup({
  provinceId,
  name,
  value,
  onChange,
}: {
  provinceId: number
  name: string
  value: number[]
  onChange: (districts: number[]) => void
}) {
  const districts = useAreas(provinceId)
  return (
    <div className="rounded-md border p-2">
      <p className="text-sm font-medium">{name}</p>
      <ul className="mt-1 grid grid-cols-2 gap-1">
        {(districts.data ?? []).map((d) => (
          <li key={d.id}>
            <label className="flex min-h-8 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={value.includes(d.id)}
                onChange={(e) =>
                  onChange(e.target.checked ? [...value, d.id] : value.filter((v) => v !== d.id))
                }
              />
              {d.name}
            </label>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Back to the company dashboard for transport companies, to the directory for everyone else. */
export function TransportBackLink() {
  const { t } = useTranslation()
  const isCompany = usePortal().portal === 'transport'
  return (
    <BackLink to={isCompany ? '/transport/dashboard' : '/transport'}>
      {t(isCompany ? 'transport.company.nav.dashboard' : 'transport.title')}
    </BackLink>
  )
}

export function RequestList({ requests }: { requests: TransportRequest[] }) {
  const { t, i18n } = useTranslation()
  return (
    <ul className="bg-card divide-y rounded-lg border shadow-sm">
      {requests.map((r) => (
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
            <StatusBadge request={r} />
          </Link>
        </li>
      ))}
    </ul>
  )
}
