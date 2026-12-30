import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Field } from '@/components/ui/field'
import { Input, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { LoadingState } from '@/components/ui/loading'
import { LoadError, SectionHeader } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { useCurrentUser } from '@/features/auth/api'
import { useFarmContext } from '@/features/farms/farmContext'
import { usePlots } from '@/features/plots/api'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'
import { kigaliToday } from '@/lib/format'

import {
  ACTIVITY_CATEGORIES,
  canEditActivity,
  useActivity,
  useCreateActivity,
  useUpdateActivity,
  type Activity,
  type ActivityCategory,
  type ActivityStatus,
} from './api'

export function ActivityFormPage() {
  const { t } = useTranslation()
  const { farm } = useFarmContext()
  const { data: me } = useCurrentUser()
  const activityId = Number(useParams().activityId)
  const editing = Number.isInteger(activityId) && activityId > 0
  const activity = useActivity(farm.id, activityId)

  if (editing && activity.isPending)
    return <LoadingState shape="form" label={t('common.loading')} />
  if (editing && activity.isError) {
    return isApiError(activity.error, 404) ? (
      <Alert variant="error">{t('records.notFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void activity.refetch()} />
    )
  }
  if (editing && activity.data && !canEditActivity(farm.my_role, activity.data, me?.id)) {
    return <Alert variant="error">{t('activities.forbidden')}</Alert>
  }
  return (
    <ActivityForm key={activity.data?.id ?? 'new'} activity={editing ? activity.data : undefined} />
  )
}

function ActivityForm({ activity }: { activity?: Activity }) {
  const { t } = useTranslation()
  const { farm } = useFarmContext()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const plots = usePlots(farm.id)
  const create = useCreateActivity(farm.id)
  const update = useUpdateActivity(farm.id)
  const mutation = activity ? update : create

  const presetStatus: ActivityStatus = params.get('status') === 'done' ? 'done' : 'planned'
  const presetPlot = Number(params.get('plot')) || null
  const [title, setTitle] = useState(activity?.title ?? '')
  const [category, setCategory] = useState<ActivityCategory | ''>(activity?.category ?? '')
  const [date, setDate] = useState(activity?.date ?? kigaliToday())
  const [status, setStatus] = useState<ActivityStatus>(activity?.status ?? presetStatus)
  const [plot, setPlot] = useState<number | null>(
    activity ? (activity.plot?.id ?? null) : presetPlot,
  )
  const [details, setDetails] = useState(activity?.details ?? '')
  const [local, setLocal] = useState<Record<string, string>>({})
  const errors = toFormErrors(mutation.error, t)
  const err = (field: string) => local[field] ?? errors.fields[field]
  const listUrl = `/farms/${farm.id}/activities`

  // An archived plot stays selectable on its existing activity only.
  const plotOptions = plots.data?.results ?? []
  const archivedPlot = activity?.plot?.archived ? activity.plot : null

  function submit(event: FormEvent) {
    event.preventDefault()
    const missing: Record<string, string> = {}
    if (!title.trim()) missing.title = t('errors.required')
    if (!category) missing.category = t('errors.required')
    if (!date) missing.date = t('errors.required')
    setLocal(missing)
    if (Object.keys(missing).length > 0 || !category) return
    const input = { title: title.trim(), category, date, status, details: details.trim() }
    // Leave an archived plot untouched; it cannot be re-selected.
    const withPlot = archivedPlot && plot === archivedPlot.id ? input : { ...input, plot }
    const onSuccess = () => navigate(status === 'done' ? `${listUrl}?view=done` : listUrl)
    if (activity) update.mutate({ id: activity.id, ...withPlot }, { onSuccess })
    else create.mutate({ ...input, plot }, { onSuccess })
  }

  const heading = activity
    ? t('activities.form.editTitle')
    : status === 'done'
      ? t('activities.recordDone')
      : t('activities.plan')

  return (
    <div className="max-w-xl space-y-5">
      <SectionHeader title={heading} />
      <form onSubmit={submit} noValidate className="space-y-5">
        {errors.form && <Alert variant="error">{errors.form}</Alert>}

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t('activities.form.status')}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(['done', 'planned'] as const).map((value) => (
              <label
                key={value}
                className="has-[:checked]:border-primary has-[:checked]:bg-accent/50 flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm"
              >
                <input
                  type="radio"
                  name="status"
                  className="accent-primary size-4"
                  checked={status === value}
                  onChange={() => setStatus(value)}
                />
                {t(`activities.form.statusOptions.${value}`)}
              </label>
            ))}
          </div>
        </fieldset>

        <Field
          label={t('activities.form.title')}
          hint={t('activities.form.titleHint')}
          error={err('title')}
        >
          <Input
            required
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('activities.form.category')} error={err('category')}>
            <Select
              required
              value={category}
              onChange={(e) => setCategory(e.target.value as ActivityCategory)}
            >
              <option value="">{t('common.choose')}</option>
              {ACTIVITY_CATEGORIES.map((value) => (
                <option key={value} value={value}>
                  {t(`activityCategories.${value}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('activities.form.date')} error={err('date')}>
            <Input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>

        <Field
          label={t('activities.form.plot')}
          optional={t('common.optional')}
          error={err('plot')}
        >
          <Select
            value={plot ?? ''}
            onChange={(e) => setPlot(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">{t('activities.form.noPlot')}</option>
            {archivedPlot && (
              <option value={archivedPlot.id} disabled>
                {t('records.archivedPlot', { name: archivedPlot.name })}
              </option>
            )}
            {plotOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field
          label={t('activities.form.details')}
          optional={t('common.optional')}
          error={err('details')}
        >
          <Textarea maxLength={2000} value={details} onChange={(e) => setDetails(e.target.value)} />
        </Field>

        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton pending={mutation.isPending} pendingLabel={t('common.saving')}>
            {activity ? t('common.saveChanges') : t('activities.form.submit')}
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
