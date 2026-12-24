import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { Alert } from '@/components/ui/alert'
import { Field } from '@/components/ui/field'
import { Input, Textarea } from '@/components/ui/input'
import { SubmitButton } from '@/components/ui/submit-button'
import type { FormErrors } from '@/lib/errors'

import { FARM_TYPES, type Farm, type FarmInput, type FarmType } from './api'
import { LocationPicker, type LocationValue } from './LocationPicker'

type Props = {
  farm?: Farm
  defaultType?: FarmType
  errors: FormErrors
  pending: boolean
  submitLabel: string
  onSubmit: (input: FarmInput) => void
}

export function FarmForm({ farm, defaultType, errors, pending, submitLabel, onSubmit }: Props) {
  const { t } = useTranslation()
  const [name, setName] = useState(farm?.name ?? '')
  const [farmType, setFarmType] = useState<FarmType | ''>(farm?.farm_type ?? defaultType ?? '')
  const [area, setArea] = useState(farm?.area_hectares ? String(Number(farm.area_hectares)) : '')
  const [description, setDescription] = useState(farm?.description ?? '')
  const [details, setDetails] = useState(farm?.location_details ?? '')
  const [location, setLocation] = useState<LocationValue>({
    province: farm?.province.id ?? null,
    district: farm?.district.id ?? null,
    sector: farm?.sector?.id ?? null,
    cell: farm?.cell?.id ?? null,
    village: farm?.village?.id ?? null,
  })
  const [local, setLocal] = useState<Record<string, string>>({})

  function submit(event: FormEvent) {
    event.preventDefault()
    const missing: Record<string, string> = {}
    if (!name.trim()) missing.name = t('errors.required')
    if (!farmType) missing.farm_type = t('farms.form.chooseType')
    if (!location.district) missing.district = t('errors.required')
    if (area && !(Number(area) > 0)) missing.area_hectares = t('farms.form.areaPositive')
    setLocal(missing)
    if (Object.keys(missing).length > 0 || !farmType) return
    onSubmit({
      name: name.trim(),
      farm_type: farmType,
      description: description.trim(),
      area_hectares: area ? area : null,
      district: location.district,
      sector: location.sector,
      cell: location.cell,
      village: location.village,
      location_details: details.trim(),
    })
  }

  const err = (field: string) => local[field] ?? errors.fields[field]

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      {errors.form && <Alert variant="error">{errors.form}</Alert>}

      <Field label={t('farms.form.name')} error={err('name')}>
        <Input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>

      <fieldset
        className="space-y-2"
        aria-describedby={err('farm_type') ? 'type-error' : undefined}
      >
        <legend className="text-sm font-medium">{t('farms.form.type')}</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {FARM_TYPES.map((type) => (
            <label
              key={type}
              className="has-[:checked]:border-primary has-[:checked]:bg-accent/50 flex cursor-pointer items-start gap-2 rounded-md border p-3 text-sm"
            >
              <input
                type="radio"
                name="farm_type"
                value={type}
                className="accent-primary mt-0.5 size-4"
                checked={farmType === type}
                onChange={() => setFarmType(type)}
              />
              <span>
                <span className="block font-medium">{t(`farmTypes.${type}.label`)}</span>
                <span className="text-muted-foreground text-xs">{t(`farmTypes.${type}.hint`)}</span>
              </span>
            </label>
          ))}
        </div>
        {err('farm_type') && (
          <p id="type-error" className="text-destructive text-sm">
            {err('farm_type')}
          </p>
        )}
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">{t('farms.form.location')}</legend>
        <p className="text-muted-foreground text-xs">{t('farms.form.locationHint')}</p>
        <LocationPicker
          value={location}
          onChange={setLocation}
          errors={{
            district: err('district'),
            sector: err('sector'),
            cell: err('cell'),
            village: err('village'),
          }}
        />
        <Field
          label={t('farms.form.locationDetails')}
          optional={t('common.optional')}
          hint={t('farms.form.locationDetailsHint')}
          error={err('location_details')}
        >
          <Input maxLength={255} value={details} onChange={(e) => setDetails(e.target.value)} />
        </Field>
      </fieldset>

      <Field
        label={t('farms.form.area')}
        optional={t('common.optional')}
        hint={t('farms.form.areaHint')}
        error={err('area_hectares')}
        className="max-w-xs"
      >
        <Input
          type="number"
          inputMode="decimal"
          min="0"
          step="0.0001"
          value={area}
          onChange={(e) => setArea(e.target.value)}
        />
      </Field>

      <Field
        label={t('farms.form.description')}
        optional={t('common.optional')}
        error={err('description')}
      >
        <Textarea
          maxLength={2000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>

      <SubmitButton pending={pending} pendingLabel={t('common.saving')}>
        {submitLabel}
      </SubmitButton>
    </form>
  )
}
