import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'

import { BackLink } from '@/components/ui/back-link'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Field } from '@/components/ui/field'
import { Input, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { LoadingState } from '@/components/ui/loading'
import { LoadError, SectionHeader } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { useFarmContext } from '@/features/farms/farmContext'
import { isValidAmount } from '@/features/finance/api'
import { serverName } from '@/i18n/serverNames'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'
import { formatCalendarDate, kigaliToday } from '@/lib/format'

import {
  ARRIVAL_TYPES,
  MOVEMENT_TYPES,
  useBatch,
  useDeleteBatch,
  useMovements,
  useSaveBatch,
  useSpecies,
  type ArrivalType,
  type Batch,
} from './api'
import { CareSection } from './CareSection'
import { MovementForm, MovementHistory } from './movements'

function useBatchFromRoute() {
  const { farm } = useFarmContext()
  const id = Number(useParams().batchId)
  return { id, batch: useBatch(farm.id, id) }
}

export function BatchFormPage() {
  const { t } = useTranslation()
  const { canEdit } = useFarmContext()
  const { id, batch } = useBatchFromRoute()
  const editing = Number.isInteger(id) && id > 0

  if (!canEdit) return <Alert variant="error">{t('livestock.forbidden')}</Alert>
  if (editing && batch.isPending) return <LoadingState shape="form" label={t('common.loading')} />
  if (editing && batch.isError) {
    return isApiError(batch.error, 404) ? (
      <Alert variant="error">{t('records.notFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void batch.refetch()} />
    )
  }
  return <BatchForm key={batch.data?.id ?? 'new'} batch={editing ? batch.data : undefined} />
}

function BatchForm({ batch }: { batch?: Batch }) {
  const { t } = useTranslation()
  const { farm } = useFarmContext()
  const navigate = useNavigate()
  const species = useSpecies(farm.id)
  const save = useSaveBatch(farm.id)
  const today = kigaliToday()
  const [speciesId, setSpeciesId] = useState<number | ''>(batch?.species.id ?? '')
  const [name, setName] = useState(batch?.name ?? '')
  const [purpose, setPurpose] = useState(batch?.purpose ?? '')
  const [startedOn, setStartedOn] = useState(batch?.started_on ?? today)
  const [notes, setNotes] = useState(batch?.notes ?? '')
  const [origin, setOrigin] = useState<ArrivalType>('purchase')
  const [count, setCount] = useState('')
  const [price, setPrice] = useState('')
  const [local, setLocal] = useState<Record<string, string>>({})
  const errors = toFormErrors(save.error, t)
  const err = (f: string) => local[f] ?? errors.fields[f]
  const all = species.data ?? []
  const ordered = [
    ...all.filter((s) => s.default_tracking === 'batch'),
    ...all.filter((s) => s.default_tracking !== 'batch'),
  ]

  function submit(event: FormEvent) {
    event.preventDefault()
    const missing: Record<string, string> = {}
    if (!speciesId) missing.species = t('errors.required')
    if (!name.trim()) missing.name = t('errors.required')
    if (!batch && !(Number(count) >= 1))
      missing.initial_count = t('livestock.movements.countInvalid')
    if (!batch && origin === 'purchase' && price.trim() && !isValidAmount(price)) {
      missing.price_rwf = t('finance.form.amountInvalid')
    }
    setLocal(missing)
    if (Object.keys(missing).length > 0 || !speciesId) return
    const onSuccess = (saved: Batch) => navigate(`/farms/${farm.id}/livestock/batches/${saved.id}`)
    const details = { name: name.trim(), purpose: purpose.trim(), notes: notes.trim() }
    if (batch) save.mutate({ id: batch.id, ...details }, { onSuccess })
    else
      save.mutate(
        {
          ...details,
          species: speciesId,
          started_on: startedOn,
          origin,
          initial_count: Number(count),
          price_rwf: origin === 'purchase' && price.trim() ? price.trim() : null,
        },
        { onSuccess },
      )
  }

  return (
    <div className="max-w-2xl space-y-5">
      <SectionHeader
        title={batch ? t('livestock.batches.editTitle') : t('livestock.batches.add')}
        description={batch ? undefined : t('livestock.batches.formHint')}
      />
      <form onSubmit={submit} noValidate className="space-y-5">
        {errors.form && <Alert variant="error">{errors.form}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('livestock.fields.species')} error={err('species')}>
            <Select
              value={speciesId}
              disabled={Boolean(batch)}
              onChange={(e) => setSpeciesId(e.target.value ? Number(e.target.value) : '')}
            >
              <option value="">{t('common.choose')}</option>
              {ordered.map((s) => (
                <option key={s.id} value={s.id}>
                  {serverName(s.name)}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={t('livestock.fields.batchName')}
            hint={t('livestock.fields.batchNameHint')}
            error={err('name')}
          >
            <Input maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        </div>
        <Field
          label={t('livestock.fields.purpose')}
          optional={t('common.optional')}
          hint={t('livestock.fields.purposeHint')}
          error={err('purpose')}
        >
          <Input maxLength={80} value={purpose} onChange={(e) => setPurpose(e.target.value)} />
        </Field>
        {!batch && (
          <fieldset className="space-y-3 rounded-md border p-4">
            <legend className="px-1 text-sm font-medium">
              {t('livestock.fields.firstArrival')}
            </legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {ARRIVAL_TYPES.map((value) => (
                <label
                  key={value}
                  className="has-[:checked]:border-primary has-[:checked]:bg-accent/50 flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm"
                >
                  <input
                    type="radio"
                    name="origin"
                    className="accent-primary size-4"
                    checked={origin === value}
                    onChange={() => setOrigin(value)}
                  />
                  {t(`movementTypes.${value}`)}
                </label>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t('livestock.fields.startedOn')} error={err('started_on')}>
                <Input
                  type="date"
                  max={today}
                  value={startedOn}
                  onChange={(e) => setStartedOn(e.target.value)}
                />
              </Field>
              <Field label={t('livestock.fields.initialCount')} error={err('initial_count')}>
                <Input
                  inputMode="numeric"
                  value={count}
                  onChange={(e) => setCount(e.target.value.replace(/\D/g, ''))}
                />
              </Field>
              {origin === 'purchase' && (
                <Field
                  label={t('livestock.movements.purchasePrice')}
                  optional={t('common.optional')}
                  error={err('price_rwf')}
                >
                  <Input
                    inputMode="decimal"
                    autoComplete="off"
                    value={price}
                    onChange={(e) => setPrice(e.target.value.replace(/[\s,]/g, ''))}
                  />
                </Field>
              )}
            </div>
          </fieldset>
        )}
        <Field
          label={t('livestock.fields.notes')}
          optional={t('common.optional')}
          error={err('notes')}
        >
          <Textarea maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton pending={save.isPending} pendingLabel={t('common.saving')}>
            {batch ? t('common.saveChanges') : t('livestock.batches.submit')}
          </SubmitButton>
          <Link
            to={
              batch
                ? `/farms/${farm.id}/livestock/batches/${batch.id}`
                : `/farms/${farm.id}/livestock?tab=batches`
            }
            className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
          >
            {t('common.cancel')}
          </Link>
        </div>
      </form>
    </div>
  )
}

export function BatchDetailPage() {
  const { t } = useTranslation()
  const { batch } = useBatchFromRoute()
  if (batch.isPending) return <LoadingState shape="detail" label={t('common.loading')} />
  if (batch.isError) {
    return isApiError(batch.error, 404) ? (
      <Alert variant="error">{t('records.notFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void batch.refetch()} />
    )
  }
  return <BatchDetail batch={batch.data} />
}

function BatchDetail({ batch }: { batch: Batch }) {
  const { t, i18n } = useTranslation()
  const { farm, canEdit } = useFarmContext()
  const navigate = useNavigate()
  const remove = useDeleteBatch(farm.id)
  const target = { kind: 'batches' as const, id: batch.id }
  const movements = useMovements(farm.id, target)
  const results = movements.data?.results ?? []
  // The batch's first arrival stays: it is the starting count (delete the batch instead).
  const firstId = results.length ? results[results.length - 1].id : undefined

  function onDelete() {
    if (!window.confirm(t('livestock.batches.deleteConfirm', { name: batch.name }))) return
    remove.mutate(batch.id, {
      onSuccess: () => navigate(`/farms/${farm.id}/livestock?tab=batches`, { replace: true }),
    })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <BackLink to={`/farms/${farm.id}/livestock?tab=batches`}>{t('livestock.title')}</BackLink>
          <h2 className="mt-3 text-xl font-bold break-words">{batch.name}</h2>
          <p className="text-muted-foreground text-sm">
            {[serverName(batch.species.name), batch.purpose].filter(Boolean).join(' · ')} ·{' '}
            {t('livestock.batches.since', {
              date: formatCalendarDate(batch.started_on, i18n.language),
            })}
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Link
              to={`/farms/${farm.id}/livestock/batches/${batch.id}/edit`}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              {t('common.edit')}
            </Link>
            {batch.movement_count <= 1 && (
              <Button variant="ghost" size="sm" onClick={onDelete} disabled={remove.isPending}>
                {t('common.delete')}
              </Button>
            )}
          </div>
        )}
      </div>
      {remove.isError && <Alert variant="error">{toFormErrors(remove.error, t).form}</Alert>}

      <section aria-labelledby="batch-count" className="bg-card rounded-lg border p-4 shadow-sm">
        <h3 id="batch-count" className="text-muted-foreground text-sm">
          {t('livestock.batches.current')}
        </h3>
        <p className="text-3xl font-semibold tabular-nums">{batch.current_count}</p>
        <p className="text-muted-foreground text-xs">{t('livestock.batches.countExplain')}</p>
      </section>
      {batch.notes && (
        <p className="text-muted-foreground text-sm whitespace-pre-line">{batch.notes}</p>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardContent className="pt-5">
            <MovementForm
              target={target}
              types={MOVEMENT_TYPES}
              minDate={batch.started_on}
              title={t('livestock.batches.recordChange')}
            />
          </CardContent>
        </Card>
        <Card aria-labelledby="batch-history">
          <CardHeader>
            <CardTitle id="batch-history">{t('livestock.batches.history')}</CardTitle>
          </CardHeader>
          <CardContent>
            <MovementHistory target={target} removable={(id) => id !== firstId} />
          </CardContent>
        </Card>
      </div>

      <CareSection target={{ kind: 'batch', id: batch.id }} minDate={batch.started_on} />
    </div>
  )
}
