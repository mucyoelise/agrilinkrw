import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'

import { BackLink } from '@/components/ui/back-link'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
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
import { formatCalendarDate, formatRWF, kigaliToday } from '@/lib/format'

import {
  ARRIVAL_TYPES,
  DEPARTURE_TYPES,
  SEXES,
  ageParts,
  animalTitle,
  useAnimal,
  useAnimals,
  useDeleteAnimal,
  useSaveAnimal,
  useSpecies,
  type Animal,
  type ArrivalType,
  type Sex,
} from './api'
import { CareSection } from './CareSection'
import { MovementForm, MovementHistory } from './movements'

function useAnimalFromRoute() {
  const { farm } = useFarmContext()
  const id = Number(useParams().animalId)
  return { id, animal: useAnimal(farm.id, id) }
}

export function AnimalFormPage() {
  const { t } = useTranslation()
  const { canEdit } = useFarmContext()
  const { id, animal } = useAnimalFromRoute()
  const editing = Number.isInteger(id) && id > 0

  if (!canEdit) return <Alert variant="error">{t('livestock.forbidden')}</Alert>
  if (editing && animal.isPending) return <LoadingState shape="form" label={t('common.loading')} />
  if (editing && animal.isError) {
    return isApiError(animal.error, 404) ? (
      <Alert variant="error">{t('records.notFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void animal.refetch()} />
    )
  }
  return <AnimalForm key={animal.data?.id ?? 'new'} animal={editing ? animal.data : undefined} />
}

function AnimalForm({ animal }: { animal?: Animal }) {
  const { t } = useTranslation()
  const { farm } = useFarmContext()
  const navigate = useNavigate()
  const species = useSpecies(farm.id)
  const save = useSaveAnimal(farm.id)
  const today = kigaliToday()
  const [speciesId, setSpeciesId] = useState<number | ''>(animal?.species.id ?? '')
  const [tag, setTag] = useState(animal?.tag ?? '')
  const [name, setName] = useState(animal?.name ?? '')
  const [breed, setBreed] = useState(animal?.breed ?? '')
  const [sex, setSex] = useState<Sex>(animal?.sex ?? 'female')
  const [birthDate, setBirthDate] = useState(animal?.birth_date ?? '')
  const [estimated, setEstimated] = useState(animal?.birth_date_estimated ?? false)
  const [mother, setMother] = useState<number | null>(animal?.mother?.id ?? null)
  const [notes, setNotes] = useState(animal?.notes ?? '')
  const [origin, setOrigin] = useState<ArrivalType>('purchase')
  const [arrivedOn, setArrivedOn] = useState(today)
  const [price, setPrice] = useState('')
  const [local, setLocal] = useState<Record<string, string>>({})
  const errors = toFormErrors(save.error, t)
  const err = (f: string) => local[f] ?? errors.fields[f]
  const females = useAnimals(farm.id, {
    status: 'all',
    sex: 'female',
    species: speciesId || undefined,
    page_size: 100,
  })
  const base = `/farms/${farm.id}/livestock/animals`
  const all = species.data ?? []
  const individual = all.filter((s) => s.default_tracking === 'individual')
  const grouped = all.filter((s) => s.default_tracking === 'batch')

  function submit(event: FormEvent) {
    event.preventDefault()
    const missing: Record<string, string> = {}
    if (!speciesId) missing.species = t('errors.required')
    if (!tag.trim()) missing.tag = t('errors.required')
    if (!animal && !arrivedOn) missing.arrived_on = t('errors.required')
    if (!animal && origin === 'purchase' && price.trim() && !isValidAmount(price)) {
      missing.price_rwf = t('finance.form.amountInvalid')
    }
    setLocal(missing)
    if (Object.keys(missing).length > 0 || !speciesId) return
    const details = {
      species: speciesId,
      tag: tag.trim(),
      name: name.trim(),
      breed: breed.trim(),
      sex,
      birth_date: birthDate || null,
      birth_date_estimated: Boolean(birthDate) && estimated,
      mother,
      notes: notes.trim(),
    }
    const onSuccess = (saved: Animal) => navigate(`${base}/${saved.id}`)
    if (animal) save.mutate({ id: animal.id, ...details }, { onSuccess })
    else
      save.mutate(
        {
          ...details,
          origin,
          arrived_on: arrivedOn,
          price_rwf: origin === 'purchase' && price.trim() ? price.trim() : null,
        },
        { onSuccess },
      )
  }

  return (
    <div className="max-w-2xl space-y-5">
      <SectionHeader
        title={animal ? t('livestock.animals.editTitle') : t('livestock.animals.add')}
      />
      <form onSubmit={submit} noValidate className="space-y-5">
        {errors.form && <Alert variant="error">{errors.form}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('livestock.fields.species')} error={err('species')}>
            <Select
              value={speciesId}
              disabled={Boolean(animal)}
              onChange={(e) => {
                setSpeciesId(e.target.value ? Number(e.target.value) : '')
                setMother(null)
              }}
            >
              <option value="">{t('common.choose')}</option>
              {[individual, grouped].map((group, i) =>
                group.length === 0 ? null : (
                  <optgroup
                    key={i}
                    label={t(
                      i === 0
                        ? 'livestock.fields.usuallyIndividual'
                        : 'livestock.fields.usuallyBatch',
                    )}
                  >
                    {group.map((s) => (
                      <option key={s.id} value={s.id}>
                        {serverName(s.name)}
                      </option>
                    ))}
                  </optgroup>
                ),
              )}
            </Select>
          </Field>
          <Field
            label={t('livestock.fields.tag')}
            hint={t('livestock.fields.tagHint')}
            error={err('tag')}
          >
            <Input maxLength={40} value={tag} onChange={(e) => setTag(e.target.value)} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={t('livestock.fields.name')}
            optional={t('common.optional')}
            error={err('name')}
          >
            <Input maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field
            label={t('livestock.fields.breed')}
            optional={t('common.optional')}
            error={err('breed')}
          >
            <Input maxLength={80} value={breed} onChange={(e) => setBreed(e.target.value)} />
          </Field>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t('livestock.fields.sex')}</legend>
          <div className="grid grid-cols-3 gap-2">
            {SEXES.map((value) => (
              <label
                key={value}
                className="has-[:checked]:border-primary has-[:checked]:bg-accent/50 flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm"
              >
                <input
                  type="radio"
                  name="sex"
                  className="accent-primary size-4"
                  checked={sex === value}
                  onChange={() => setSex(value)}
                />
                {t(`sexes.${value}`)}
              </label>
            ))}
          </div>
          {err('sex') && <p className="text-destructive text-sm">{err('sex')}</p>}
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
          <Field
            label={t('livestock.fields.birthDate')}
            optional={t('common.optional')}
            error={err('birth_date')}
          >
            <Input
              type="date"
              max={today}
              value={birthDate}
              onChange={(e) => setBirthDate(e.target.value)}
            />
          </Field>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="accent-primary size-4"
              disabled={!birthDate}
              checked={estimated}
              onChange={(e) => setEstimated(e.target.checked)}
            />
            {t('livestock.fields.estimated')}
          </label>
        </div>
        <Field
          label={t('livestock.fields.mother')}
          optional={t('common.optional')}
          error={err('mother')}
        >
          <Select
            value={mother ?? ''}
            disabled={!speciesId}
            onChange={(e) => setMother(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">{t('livestock.fields.noMother')}</option>
            {(females.data?.results ?? [])
              .filter((f) => f.id !== animal?.id)
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {animalTitle(f)}
                </option>
              ))}
          </Select>
        </Field>

        {!animal && (
          <fieldset className="space-y-3 rounded-md border p-4">
            <legend className="px-1 text-sm font-medium">{t('livestock.fields.arrival')}</legend>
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
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('livestock.fields.arrivedOn')} error={err('arrived_on')}>
                <Input
                  type="date"
                  max={today}
                  value={arrivedOn}
                  onChange={(e) => setArrivedOn(e.target.value)}
                />
              </Field>
              {origin === 'purchase' && (
                <Field
                  label={t('livestock.movements.purchasePrice')}
                  optional={t('common.optional')}
                  hint={t('livestock.movements.priceHint')}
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
            {animal ? t('common.saveChanges') : t('livestock.animals.submit')}
          </SubmitButton>
          <Link
            to={animal ? `${base}/${animal.id}` : `/farms/${farm.id}/livestock`}
            className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
          >
            {t('common.cancel')}
          </Link>
        </div>
      </form>
    </div>
  )
}

export function AnimalDetailPage() {
  const { t } = useTranslation()
  const { animal } = useAnimalFromRoute()
  if (animal.isPending) return <LoadingState shape="detail" label={t('common.loading')} />
  if (animal.isError) {
    return isApiError(animal.error, 404) ? (
      <Alert variant="error">{t('records.notFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void animal.refetch()} />
    )
  }
  return <AnimalDetail animal={animal.data} />
}

function AnimalDetail({ animal }: { animal: Animal }) {
  const { t, i18n } = useTranslation()
  const { farm, canEdit } = useFarmContext()
  const navigate = useNavigate()
  const remove = useDeleteAnimal(farm.id)
  const lang = i18n.language
  const age = animal.birth_date ? ageParts(animal.birth_date, kigaliToday()) : null
  const target = { kind: 'animals' as const, id: animal.id }

  const facts: [string, string][] = [
    [t('livestock.fields.sex'), t(`sexes.${animal.sex}`)],
    [t('livestock.fields.breed'), animal.breed || '—'],
    [
      t('livestock.fields.birthDate'),
      animal.birth_date
        ? `${formatCalendarDate(animal.birth_date, lang)}${animal.birth_date_estimated ? ` (${t('livestock.fields.approx')})` : ''}`
        : '—',
    ],
    [
      t('livestock.fields.age'),
      age ? t('livestock.fields.ageValue', { years: age.years, months: age.months }) : '—',
    ],
    [
      t('livestock.fields.mother'),
      animal.mother
        ? `#${animal.mother.tag}${animal.mother.name ? ` (${animal.mother.name})` : ''}`
        : '—',
    ],
  ]

  function onDelete() {
    if (!window.confirm(t('livestock.animals.deleteConfirm', { title: animalTitle(animal) })))
      return
    remove.mutate(animal.id, {
      onSuccess: () => navigate(`/farms/${farm.id}/livestock`, { replace: true }),
    })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <BackLink to={`/farms/${farm.id}/livestock`}>{t('livestock.title')}</BackLink>
          <h2 className="mt-3 text-xl font-bold break-words">{animalTitle(animal)}</h2>
          <Badge variant={animal.status === 'active' ? 'success' : 'outline'} className="mt-2">
            {t(`animalStatuses.${animal.status}`)}
          </Badge>
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Link
              to={`/farms/${farm.id}/livestock/animals/${animal.id}/edit`}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              {t('common.edit')}
            </Link>
            {!animal.departure && (
              <Button variant="ghost" size="sm" onClick={onDelete} disabled={remove.isPending}>
                {t('common.delete')}
              </Button>
            )}
          </div>
        )}
      </div>
      {remove.isError && <Alert variant="error">{toFormErrors(remove.error, t).form}</Alert>}

      <dl className="bg-card grid gap-3 rounded-lg border p-4 text-sm shadow-sm sm:grid-cols-3 lg:grid-cols-5">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground text-xs">{label}</dt>
            <dd className="font-medium break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {animal.notes && (
        <p className="text-muted-foreground text-sm whitespace-pre-line">{animal.notes}</p>
      )}

      <Card aria-labelledby="animal-movements">
        <CardHeader>
          <CardTitle id="animal-movements">{t('livestock.animals.history')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <MovementHistory target={target} removable={(id) => id === animal.departure?.id} />
          {animal.arrival?.price_rwf && (
            <p className="text-muted-foreground text-xs">
              {t('livestock.animals.bought', { price: formatRWF(animal.arrival.price_rwf, lang) })}
            </p>
          )}
          {animal.status === 'active' ? (
            <div className="border-t pt-4">
              <MovementForm
                target={target}
                types={DEPARTURE_TYPES}
                minDate={animal.arrival?.date}
                title={t('livestock.animals.recordDeparture')}
              />
            </div>
          ) : (
            canEdit && (
              <p className="text-muted-foreground text-xs">{t('livestock.animals.undoHint')}</p>
            )
          )}
        </CardContent>
      </Card>

      <CareSection
        target={{ kind: 'animal', id: animal.id }}
        animal={animal}
        minDate={animal.arrival?.date}
        maxDate={animal.departure?.date}
      />
    </div>
  )
}
