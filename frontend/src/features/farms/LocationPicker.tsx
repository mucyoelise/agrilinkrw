import { useTranslation } from 'react-i18next'

import { Field } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { serverName } from '@/i18n/serverNames'

import { useAreas, type Area } from './api'

export type LocationValue = {
  province: number | null
  district: number | null
  sector: number | null
  cell: number | null
  village: number | null
}

const LEVELS = ['province', 'district', 'sector', 'cell', 'village'] as const
type Level = (typeof LEVELS)[number]

type Props = {
  value: LocationValue
  onChange: (value: LocationValue) => void
  errors: Partial<Record<Level, string>>
}

/** Cascading Rwanda location selects. Lower levels appear only when data exists for them. */
export function LocationPicker({ value, onChange, errors }: Props) {
  const provinces = useAreas(null, 'province')
  const districts = useAreas(value.province)
  const sectors = useAreas(value.district)
  const cells = useAreas(value.sector)
  const villages = useAreas(value.cell)
  const options: Record<Level, ReturnType<typeof useAreas>> = {
    province: provinces,
    district: districts,
    sector: sectors,
    cell: cells,
    village: villages,
  }

  function select(level: Level, id: number | null) {
    const next = { ...value, [level]: id }
    // Clear everything below the changed level.
    for (const lower of LEVELS.slice(LEVELS.indexOf(level) + 1)) next[lower] = null
    onChange(next)
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {LEVELS.map((level, index) => {
        const parentLevel = index > 0 ? LEVELS[index - 1] : null
        const parentSelected = parentLevel === null || value[parentLevel] !== null
        const query = options[level]
        const areas = query.data ?? []
        // Optional levels are shown only when the parent has imported children.
        const required = level === 'province' || level === 'district'
        if (!required && (!parentSelected || (query.isSuccess && areas.length === 0))) return null
        return (
          <AreaSelect
            key={level}
            level={level}
            required={required}
            areas={areas}
            loading={parentSelected && query.isPending}
            failed={query.isError}
            disabled={!parentSelected}
            value={value[level]}
            onChange={(id) => select(level, id)}
            error={errors[level]}
          />
        )
      })}
    </div>
  )
}

function AreaSelect({
  level,
  required,
  areas,
  loading,
  failed,
  disabled,
  value,
  onChange,
  error,
}: {
  level: Level
  required: boolean
  areas: Area[]
  loading: boolean
  failed: boolean
  disabled: boolean
  value: number | null
  onChange: (id: number | null) => void
  error?: string
}) {
  const { t } = useTranslation()
  const placeholder = loading
    ? t('common.loading')
    : failed
      ? t('errors.loadFailed')
      : t('location.choose', { level: t(`location.${level}`).toLowerCase() })
  return (
    <Field
      label={t(`location.${level}`)}
      optional={required ? undefined : t('common.optional')}
      error={error}
    >
      <Select
        required={required}
        disabled={disabled || loading || failed}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
      >
        <option value="">{placeholder}</option>
        {areas.map((area) => (
          <option key={area.id} value={area.id}>
            {serverName(area.name)}
          </option>
        ))}
      </Select>
    </Field>
  )
}
