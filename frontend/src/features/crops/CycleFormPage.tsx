import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { buttonVariants } from '@/components/ui/button-variants'
import { Field } from '@/components/ui/field'
import { Input, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { LoadingState } from '@/components/ui/loading'
import { LoadError, SectionHeader } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { useFarmContext } from '@/features/farms/farmContext'
import { usePlots } from '@/features/plots/api'
import { serverName } from '@/i18n/serverNames'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'
import { kigaliToday } from '@/lib/format'

import {
  CROP_CATEGORIES,
  CYCLE_STATUSES,
  SEASONS,
  useCreateCycle,
  useCropTypes,
  useCycle,
  useUpdateCycle,
  type CycleStatus,
  type PlantingCycle,
  type Season,
} from './api'

export function CycleFormPage() {
  const { t } = useTranslation()
  const { farm, canEdit } = useFarmContext()
  const cycleId = Number(useParams().cycleId)
  const editing = Number.isInteger(cycleId) && cycleId > 0
  const cycle = useCycle(farm.id, cycleId)

  if (!canEdit) return <Alert variant="error">{t('crops.forbidden')}</Alert>
  if (editing && cycle.isPending) return <LoadingState shape="form" label={t('common.loading')} />
  if (editing && cycle.isError) {
    return isApiError(cycle.error, 404) ? (
      <Alert variant="error">{t('records.notFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void cycle.refetch()} />
    )
  }
  return <CycleForm key={cycle.data?.id ?? 'new'} cycle={editing ? cycle.data : undefined} />
}

function CycleForm({ cycle }: { cycle?: PlantingCycle }) {
  const { t } = useTranslation()
  const { farm } = useFarmContext()
  const navigate = useNavigate()
  const cropTypes = useCropTypes(farm.id)
  const plots = usePlots(farm.id)
  const create = useCreateCycle(farm.id)
  const update = useUpdateCycle(farm.id, cycle?.id ?? 0)
  const mutation = cycle ? update : create
  const today = kigaliToday()

  const [cropType, setCropType] = useState<number | ''>(cycle?.crop_type.id ?? '')
  const [variety, setVariety] = useState(cycle?.variety ?? '')
  const [plot, setPlot] = useState<number | ''>(cycle?.plot.id ?? '')
  const [season, setSeason] = useState<Season | ''>(cycle?.season ?? '')
  const [seasonYear, setSeasonYear] = useState(String(cycle?.season_year ?? today.slice(0, 4)))
  const [plantingDate, setPlantingDate] = useState(cycle?.planting_date ?? today)
  const [expected, setExpected] = useState(cycle?.expected_harvest_date ?? '')
  const [status, setStatus] = useState<CycleStatus>(cycle?.status ?? 'growing')
  const [endedOn, setEndedOn] = useState(cycle?.ended_on ?? '')
  const [notes, setNotes] = useState(cycle?.notes ?? '')
  const [local, setLocal] = useState<Record<string, string>>({})
  const errors = toFormErrors(mutation.error, t)
  const err = (field: string) => local[field] ?? errors.fields[field]
  const listUrl = `/farms/${farm.id}/crops`
  const closed = status === 'harvested' || status === 'failed'
  const archivedPlot = cycle?.plot.archived ? cycle.plot : null

  function submit(event: FormEvent) {
    event.preventDefault()
    const missing: Record<string, string> = {}
    if (!cropType) missing.crop_type = t('errors.required')
    if (!plot) missing.plot = t('errors.required')
    if (!plantingDate) missing.planting_date = t('errors.required')
    if (season && !/^\d{4}$/.test(seasonYear)) missing.season_year = t('crops.form.yearInvalid')
    if (expected && plantingDate && expected < plantingDate) {
      missing.expected_harvest_date = t('crops.form.beforePlanting')
    }
    setLocal(missing)
    if (Object.keys(missing).length > 0 || !cropType || !plot) return
    const input = {
      crop_type: cropType,
      variety: variety.trim(),
      plot,
      season,
      season_year: season ? Number(seasonYear) : null,
      planting_date: plantingDate,
      expected_harvest_date: expected || null,
      status,
      ended_on: closed ? endedOn || null : null,
      notes: notes.trim(),
    }
    const payload = archivedPlot && plot === archivedPlot.id ? { ...input, plot: undefined } : input
    const onSuccess = (saved: PlantingCycle) => navigate(`${listUrl}/${saved.id}`)
    if (cycle) update.mutate(payload, { onSuccess })
    else create.mutate(input, { onSuccess })
  }

  const types = cropTypes.data ?? []
  const noPlots = plots.data?.count === 0

  return (
    <div className="max-w-2xl space-y-5">
      <SectionHeader title={cycle ? t('crops.form.editTitle') : t('crops.start')} />
      {noPlots && !cycle ? (
        <Alert variant="info" className="flex flex-wrap items-center gap-3">
          {t('crops.form.needPlot')}
          <Link to={`/farms/${farm.id}/plots/new`} className={buttonVariants({ size: 'sm' })}>
            {t('plots.add')}
          </Link>
        </Alert>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-5">
          {errors.form && <Alert variant="error">{errors.form}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={t('crops.fields.crop')}
              error={err('crop_type')}
              hint={
                <Link
                  to={`${listUrl}/types`}
                  className="text-primary underline underline-offset-4 hover:decoration-2"
                >
                  {t('crops.form.cropMissing')}
                </Link>
              }
            >
              <Select
                required
                value={cropType}
                onChange={(e) => setCropType(e.target.value ? Number(e.target.value) : '')}
              >
                <option value="">{t('common.choose')}</option>
                {CROP_CATEGORIES.map((category) => {
                  const options = types.filter((c) => c.category === category)
                  if (options.length === 0) return null
                  return (
                    <optgroup key={category} label={t(`cropCategories.${category}`)}>
                      {options.map((c) => (
                        <option key={c.id} value={c.id}>
                          {serverName(c.name)}
                        </option>
                      ))}
                    </optgroup>
                  )
                })}
              </Select>
            </Field>
            <Field
              label={t('crops.fields.variety')}
              optional={t('common.optional')}
              error={err('variety')}
            >
              <Input maxLength={120} value={variety} onChange={(e) => setVariety(e.target.value)} />
            </Field>
          </div>

          <Field label={t('crops.fields.plot')} error={err('plot')}>
            <Select
              required
              value={plot}
              onChange={(e) => setPlot(e.target.value ? Number(e.target.value) : '')}
            >
              <option value="">{t('common.choose')}</option>
              {archivedPlot && (
                <option value={archivedPlot.id} disabled>
                  {t('records.archivedPlot', { name: archivedPlot.name })}
                </option>
              )}
              {(plots.data?.results ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">
              {t('crops.fields.season')}{' '}
              <span className="text-muted-foreground font-normal">({t('common.optional')})</span>
            </legend>
            <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
              <Field label={t('crops.form.seasonName')} error={err('season')}>
                <Select value={season} onChange={(e) => setSeason(e.target.value as Season | '')}>
                  <option value="">{t('crops.form.noSeason')}</option>
                  {SEASONS.map((s) => (
                    <option key={s} value={s}>
                      {t(`seasons.${s}`)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('crops.form.seasonYear')} error={err('season_year')}>
                <Input
                  inputMode="numeric"
                  maxLength={4}
                  disabled={!season}
                  value={seasonYear}
                  onChange={(e) => setSeasonYear(e.target.value.replace(/\D/g, ''))}
                />
              </Field>
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('crops.fields.planted')} error={err('planting_date')}>
              <Input
                type="date"
                required
                value={plantingDate}
                onChange={(e) => setPlantingDate(e.target.value)}
              />
            </Field>
            <Field
              label={t('crops.fields.expectedHarvest')}
              optional={t('common.optional')}
              error={err('expected_harvest_date')}
            >
              <Input type="date" value={expected} onChange={(e) => setExpected(e.target.value)} />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('crops.fields.status')} error={err('status')}>
              <Select value={status} onChange={(e) => setStatus(e.target.value as CycleStatus)}>
                {CYCLE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t(`cycleStatuses.${s}`)}
                  </option>
                ))}
              </Select>
            </Field>
            {closed && (
              <Field
                label={t('crops.fields.endedOn')}
                optional={t('common.optional')}
                error={err('ended_on')}
              >
                <Input type="date" value={endedOn} onChange={(e) => setEndedOn(e.target.value)} />
              </Field>
            )}
          </div>

          <Field
            label={t('crops.fields.notes')}
            optional={t('common.optional')}
            error={err('notes')}
          >
            <Textarea maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>

          <div className="flex flex-wrap items-center gap-3">
            <SubmitButton pending={mutation.isPending} pendingLabel={t('common.saving')}>
              {cycle ? t('common.saveChanges') : t('crops.form.submit')}
            </SubmitButton>
            <Link
              to={cycle ? `${listUrl}/${cycle.id}` : listUrl}
              className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
            >
              {t('common.cancel')}
            </Link>
          </div>
        </form>
      )}
    </div>
  )
}
