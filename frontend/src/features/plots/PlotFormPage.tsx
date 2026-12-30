import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Field } from '@/components/ui/field'
import { Input, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { LoadingState } from '@/components/ui/loading'
import { LoadError, SectionHeader } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { useFarmContext } from '@/features/farms/farmContext'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'

import { AREA_UNITS, useCreatePlot, usePlot, useUpdatePlot, type AreaUnit, type Plot } from './api'

/** Create (`/plots/new`) or edit (`/plots/:plotId/edit`) a plot. Owners and managers only. */
export function PlotFormPage() {
  const { t } = useTranslation()
  const { farm, canEdit } = useFarmContext()
  const plotId = Number(useParams().plotId)
  const editing = Number.isInteger(plotId) && plotId > 0
  const plot = usePlot(farm.id, plotId)

  if (!canEdit) return <Alert variant="error">{t('plots.forbidden')}</Alert>
  if (editing && plot.isPending) return <LoadingState shape="form" label={t('common.loading')} />
  if (editing && plot.isError) {
    return isApiError(plot.error, 404) ? (
      <Alert variant="error">{t('records.notFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void plot.refetch()} />
    )
  }
  return <PlotForm key={plot.data?.id ?? 'new'} plot={editing ? plot.data : undefined} />
}

function PlotForm({ plot }: { plot?: Plot }) {
  const { t } = useTranslation()
  const { farm } = useFarmContext()
  const navigate = useNavigate()
  const create = useCreatePlot(farm.id)
  const update = useUpdatePlot(farm.id, plot?.id ?? 0)
  const mutation = plot ? update : create
  const [name, setName] = useState(plot?.name ?? '')
  const [area, setArea] = useState(plot ? String(Number(plot.area_value)) : '')
  const [unit, setUnit] = useState<AreaUnit>(plot?.area_unit ?? 'hectare')
  const [notes, setNotes] = useState(plot?.notes ?? '')
  const [local, setLocal] = useState<Record<string, string>>({})
  const errors = toFormErrors(mutation.error, t)
  const err = (field: string) => local[field] ?? errors.fields[field]
  const listUrl = `/farms/${farm.id}/plots`

  function submit(event: FormEvent) {
    event.preventDefault()
    const missing: Record<string, string> = {}
    if (!name.trim()) missing.name = t('errors.required')
    if (!area.trim()) missing.area_value = t('errors.required')
    else if (!(Number(area) > 0)) missing.area_value = t('plots.form.areaPositive')
    setLocal(missing)
    if (Object.keys(missing).length > 0) return
    mutation.mutate(
      { name: name.trim(), area_value: area.trim(), area_unit: unit, notes: notes.trim() },
      { onSuccess: () => navigate(listUrl) },
    )
  }

  return (
    <div className="max-w-xl space-y-5">
      <SectionHeader
        title={plot ? t('plots.form.editTitle', { name: plot.name }) : t('plots.add')}
      />
      <form onSubmit={submit} noValidate className="space-y-5">
        {errors.form && <Alert variant="error">{errors.form}</Alert>}
        <Field label={t('plots.form.name')} hint={t('plots.form.nameHint')} error={err('name')}>
          <Input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
          <Field label={t('plots.form.area')} error={err('area_value')}>
            <Input
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              required
              value={area}
              onChange={(e) => setArea(e.target.value)}
            />
          </Field>
          <Field label={t('plots.form.unit')} error={err('area_unit')}>
            <Select value={unit} onChange={(e) => setUnit(e.target.value as AreaUnit)}>
              {AREA_UNITS.map((value) => (
                <option key={value} value={value}>
                  {t(`areaUnits.${value}.label`)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <p className="text-muted-foreground -mt-2 text-xs">{t('plots.form.unitHint')}</p>
        <Field label={t('plots.form.notes')} optional={t('common.optional')} error={err('notes')}>
          <Textarea maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton pending={mutation.isPending} pendingLabel={t('common.saving')}>
            {plot ? t('common.saveChanges') : t('plots.form.submit')}
          </SubmitButton>
          <Link
            to={listUrl}
            className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
          >
            {t('common.cancel')}
          </Link>
        </div>
      </form>
    </div>
  )
}
