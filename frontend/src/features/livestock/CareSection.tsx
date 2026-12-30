import type { TFunction } from 'i18next'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { LoadingState } from '@/components/ui/loading'
import { LoadError } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { useCurrentUser } from '@/features/auth/api'
import { useFarmContext } from '@/features/farms/farmContext'
import { isValidAmount } from '@/features/finance/api'
import { isPositiveDecimal } from '@/features/crops/api'
import { toFormErrors } from '@/lib/errors'
import { formatCalendarDate, formatRWF, kigaliToday } from '@/lib/format'
import { cn } from '@/lib/utils'

import { useAnimals, type Animal } from './api'
import {
  BREEDING_METHODS,
  BREEDING_OUTCOMES,
  FEED_UNITS,
  HEALTH_KINDS,
  PRODUCTS,
  UNITS_FOR_PRODUCT,
  useCareRecords,
  useCareSummary,
  useDeleteCare,
  useSaveCare,
  type BreedingOutcome,
  type CareKind,
  type CareTarget,
  type FeedUnit,
  type HealthKind,
  type Product,
  type ProductUnit,
} from './care'

type Props = { target: CareTarget; minDate?: string; maxDate?: string; animal?: Animal }

/** Care records of one animal or batch: totals plus health, feeding, production, breeding. */
export function CareSection({ target, minDate, maxDate, animal }: Props) {
  const { t } = useTranslation()
  const tabs: CareKind[] = ['health', 'feeding', 'production']
  if (animal?.sex === 'female') tabs.push('breeding')
  const [tab, setTab] = useState<CareKind>('health')

  return (
    <div className="space-y-6">
      <CareTotals target={target} />
      <Card aria-labelledby="care-title">
        <CardHeader>
          <CardTitle id="care-title">{t('care.title')}</CardTitle>
          <CardDescription>{t('care.description')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div
            role="tablist"
            aria-label={t('care.title')}
            className="bg-muted flex w-fit max-w-full overflow-x-auto rounded-md p-1"
          >
            {tabs.map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                onClick={() => setTab(value)}
                className={cn(
                  'min-h-9 shrink-0 rounded px-3 text-sm font-medium',
                  tab === value
                    ? 'bg-card shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {t(`care.tabs.${value}`)}
              </button>
            ))}
          </div>
          {tab === 'health' && <HealthTab target={target} minDate={minDate} maxDate={maxDate} />}
          {tab === 'feeding' && <FeedingTab target={target} minDate={minDate} maxDate={maxDate} />}
          {tab === 'production' && (
            <ProductionTab target={target} minDate={minDate} maxDate={maxDate} />
          )}
          {tab === 'breeding' && animal && (
            <BreedingTab animal={animal} minDate={minDate} maxDate={maxDate} />
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function quantity(value: string, unit: string, t: TFunction, lang: string) {
  const n = Number(value)
  const formatted = new Intl.NumberFormat(lang === 'rw' ? 'rw-RW' : 'en-RW', {
    maximumFractionDigits: 3,
  }).format(n)
  return t(`careUnits.${unit}`, { count: n, value: formatted })
}

function CareTotals({ target }: { target: CareTarget }) {
  const { t, i18n } = useTranslation()
  const { farm } = useFarmContext()
  const summary = useCareSummary(farm.id, target)
  const lang = i18n.language
  if (summary.isPending) return null
  if (summary.isError) return <LoadError onRetry={() => void summary.refetch()} />
  const data = summary.data
  const empty = data.production.length === 0 && data.feed.length === 0 && data.health_events === 0
  if (empty && !data.costs) return null

  return (
    <section aria-labelledby="care-totals" className="bg-card rounded-lg border p-4 shadow-sm">
      <h3 id="care-totals" className="text-muted-foreground text-sm">
        {t('care.totals.title')}
      </h3>
      <dl className="mt-2 grid gap-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground text-xs">{t('care.totals.production')}</dt>
          <dd className="font-medium">
            {data.production.length
              ? data.production
                  .map(
                    (row) =>
                      `${t(`products.${row.product}`)}: ${quantity(row.quantity, row.unit, t, lang)}`,
                  )
                  .join(' · ')
              : '—'}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">{t('care.totals.feed')}</dt>
          <dd className="font-medium">
            {data.feed.length
              ? data.feed
                  .map((row) => `${row.feed}: ${quantity(row.quantity, row.unit, t, lang)}`)
                  .join(' · ')
              : '—'}
          </dd>
        </div>
        {data.costs && (
          <div>
            <dt className="text-muted-foreground text-xs">{t('care.totals.costs')}</dt>
            <dd className="font-medium tabular-nums">
              {t('care.totals.costsValue', {
                feed: formatRWF(data.costs.feed, lang),
                health: formatRWF(data.costs.health, lang),
              })}
            </dd>
          </div>
        )}
      </dl>
    </section>
  )
}

/** List with delete rules shared by the tabs. */
function CareList<
  R extends {
    id: number
    date: string
    created_by: { id: number } | null
    cost_rwf?: string | null
  },
>({
  kind,
  records,
  render,
  emptyLabel,
}: {
  kind: CareKind
  records: {
    isPending: boolean
    isError: boolean
    refetch: () => unknown
    data?: { count: number; results: R[] }
  }
  render: (record: R) => ReactNode
  emptyLabel: string
}) {
  const { t, i18n } = useTranslation()
  const { farm, canEdit } = useFarmContext()
  const { data: me } = useCurrentUser()
  const remove = useDeleteCare(farm.id, kind)
  if (records.isPending) return <LoadingState label={t('common.loading')} />
  if (records.isError) return <LoadError onRetry={() => void records.refetch()} />
  if (!records.data || records.data.count === 0)
    return <p className="text-muted-foreground text-sm">{emptyLabel}</p>
  return (
    <>
      {remove.isError && <Alert variant="error">{toFormErrors(remove.error, t).form}</Alert>}
      <ul className="divide-y rounded-md border">
        {records.data.results.map((record) => {
          const canChange = canEdit || (record.created_by?.id === me?.id && !record.cost_rwf)
          return (
            <li key={record.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 p-3 text-sm">
              <span className="text-muted-foreground w-28 shrink-0">
                {formatCalendarDate(record.date, i18n.language)}
              </span>
              <div className="min-w-0 flex-1 basis-48">{render(record)}</div>
              {record.cost_rwf && (
                <span className="tabular-nums">{formatRWF(record.cost_rwf, i18n.language)}</span>
              )}
              {canChange && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={remove.isPending}
                  aria-label={t('care.deleteNamed', {
                    date: formatCalendarDate(record.date, i18n.language),
                  })}
                  onClick={() => {
                    const message = record.cost_rwf
                      ? t('care.deleteConfirmCost')
                      : t('care.deleteConfirm')
                    if (window.confirm(message)) remove.mutate(record.id)
                  }}
                >
                  {t('common.delete')}
                </Button>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}

type TabProps = { target: CareTarget; minDate?: string; maxDate?: string }

function useCareForm(kind: CareKind) {
  const { t } = useTranslation()
  const { farm } = useFarmContext()
  const save = useSaveCare(farm.id, kind)
  const [local, setLocal] = useState<Record<string, string>>({})
  const errors = toFormErrors(save.error, t)
  return { save, setLocal, errors, err: (f: string) => local[f] ?? errors.fields[f] }
}

function targetBody(target: CareTarget) {
  return target.kind === 'animal' ? { animal: target.id } : { batch: target.id }
}

function DateField({
  value,
  onChange,
  error,
  minDate,
  maxDate,
}: {
  value: string
  onChange: (v: string) => void
  error?: string
  minDate?: string
  maxDate?: string
}) {
  const { t } = useTranslation()
  return (
    <Field label={t('care.fields.date')} error={error}>
      <Input
        type="date"
        min={minDate}
        max={maxDate ?? kigaliToday()}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  )
}

function CostField({
  value,
  onChange,
  error,
  hint,
}: {
  value: string
  onChange: (v: string) => void
  error?: string
  hint: string
}) {
  const { t } = useTranslation()
  const { canEdit } = useFarmContext()
  if (!canEdit) return null
  return (
    <Field label={t('care.fields.cost')} optional={t('common.optional')} hint={hint} error={error}>
      <Input
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[\s,]/g, ''))}
      />
    </Field>
  )
}

function HealthTab({ target, minDate, maxDate }: TabProps) {
  const { t, i18n } = useTranslation()
  const { farm } = useFarmContext()
  const records = useCareRecords(farm.id, 'health', target)
  const { save, setLocal, errors, err } = useCareForm('health')
  const [date, setDate] = useState(maxDate ?? kigaliToday())
  const [kind, setKind] = useState<HealthKind | ''>('')
  const [title, setTitle] = useState('')
  const [givenBy, setGivenBy] = useState('')
  const [nextDue, setNextDue] = useState('')
  const [cost, setCost] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    const missing: Record<string, string> = {}
    if (!kind) missing.kind = t('errors.required')
    if (!title.trim()) missing.title = t('errors.required')
    if (nextDue && nextDue <= date) missing.next_due_date = t('care.health.dueAfter')
    if (cost.trim() && !isValidAmount(cost)) missing.cost_rwf = t('finance.form.amountInvalid')
    setLocal(missing)
    if (Object.keys(missing).length > 0) return
    save.mutate(
      {
        ...targetBody(target),
        date,
        kind,
        title: title.trim(),
        given_by: givenBy.trim(),
        next_due_date: nextDue || null,
        ...(cost.trim() ? { cost_rwf: cost.trim() } : {}),
      },
      {
        onSuccess: () => {
          setTitle('')
          setGivenBy('')
          setNextDue('')
          setCost('')
        },
      },
    )
  }

  return (
    <div className="space-y-4">
      <CareList
        kind="health"
        records={records}
        emptyLabel={t('care.health.empty')}
        render={(r) => (
          <>
            <p className="font-medium break-words">
              {t(`healthKinds.${r.kind}`)}: {r.title}
            </p>
            <p className="text-muted-foreground text-xs">
              {[
                r.given_by,
                r.next_due_date &&
                  t('care.health.nextDue', {
                    date: formatCalendarDate(r.next_due_date, i18n.language),
                  }),
              ]
                .filter(Boolean)
                .join(' · ')}
              {r.next_due_date && !r.reminder_open && (
                <Badge variant="outline" className="ml-2">
                  {t('care.health.resolved')}
                </Badge>
              )}
            </p>
          </>
        )}
      />
      <form
        onSubmit={submit}
        noValidate
        className="space-y-3 border-t pt-4"
        aria-labelledby="add-health"
      >
        <h3 id="add-health" className="font-medium">
          {t('care.health.add')}
        </h3>
        {errors.form && <Alert variant="error">{errors.form}</Alert>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('care.health.kind')} error={err('kind')}>
            <Select value={kind} onChange={(e) => setKind(e.target.value as HealthKind)}>
              <option value="">{t('common.choose')}</option>
              {HEALTH_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`healthKinds.${k}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={t('care.health.title')}
            hint={t('care.health.titleHint')}
            error={err('title')}
          >
            <Input maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <DateField
            value={date}
            onChange={setDate}
            error={err('date')}
            minDate={minDate}
            maxDate={maxDate}
          />
          <Field
            label={t('care.health.nextDueLabel')}
            optional={t('common.optional')}
            hint={t('care.health.nextDueHint')}
            error={err('next_due_date')}
          >
            <Input
              type="date"
              min={date}
              value={nextDue}
              onChange={(e) => setNextDue(e.target.value)}
            />
          </Field>
          <Field
            label={t('care.health.givenBy')}
            optional={t('common.optional')}
            error={err('given_by')}
          >
            <Input maxLength={120} value={givenBy} onChange={(e) => setGivenBy(e.target.value)} />
          </Field>
        </div>
        <div className="max-w-xs">
          <CostField
            value={cost}
            onChange={setCost}
            error={err('cost_rwf')}
            hint={t('care.health.costHint')}
          />
        </div>
        <SubmitButton size="sm" pending={save.isPending} pendingLabel={t('common.saving')}>
          {t('care.save')}
        </SubmitButton>
      </form>
    </div>
  )
}

function FeedingTab({ target, minDate, maxDate }: TabProps) {
  const { t, i18n } = useTranslation()
  const { farm } = useFarmContext()
  const records = useCareRecords(farm.id, 'feeding', target)
  const { save, setLocal, errors, err } = useCareForm('feeding')
  const [date, setDate] = useState(maxDate ?? kigaliToday())
  const [feed, setFeed] = useState('')
  const [qty, setQty] = useState('')
  const [unit, setUnit] = useState<FeedUnit>('kg')
  const [cost, setCost] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    const missing: Record<string, string> = {}
    if (!feed.trim()) missing.feed = t('errors.required')
    if (!isPositiveDecimal(qty)) missing.quantity = t('crops.form.quantityInvalid')
    if (cost.trim() && !isValidAmount(cost)) missing.cost_rwf = t('finance.form.amountInvalid')
    setLocal(missing)
    if (Object.keys(missing).length > 0) return
    save.mutate(
      {
        ...targetBody(target),
        date,
        feed: feed.trim(),
        quantity: qty.trim(),
        unit,
        ...(cost.trim() ? { cost_rwf: cost.trim() } : {}),
      },
      {
        onSuccess: () => {
          setQty('')
          setCost('')
        },
      },
    )
  }

  return (
    <div className="space-y-4">
      <CareList
        kind="feeding"
        records={records}
        emptyLabel={t('care.feeding.empty')}
        render={(r) => (
          <p className="font-medium break-words">
            {r.feed}: {quantity(r.quantity, r.unit, t, i18n.language)}
          </p>
        )}
      />
      <form
        onSubmit={submit}
        noValidate
        className="space-y-3 border-t pt-4"
        aria-labelledby="add-feeding"
      >
        <h3 id="add-feeding" className="font-medium">
          {t('care.feeding.add')}
        </h3>
        {errors.form && <Alert variant="error">{errors.form}</Alert>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label={t('care.feeding.feed')}
            hint={t('care.feeding.feedHint')}
            error={err('feed')}
          >
            <Input maxLength={120} value={feed} onChange={(e) => setFeed(e.target.value)} />
          </Field>
          <DateField
            value={date}
            onChange={setDate}
            error={err('date')}
            minDate={minDate}
            maxDate={maxDate}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-[1fr_8rem_1fr]">
          <Field label={t('care.fields.quantity')} error={err('quantity')}>
            <Input
              inputMode="decimal"
              value={qty}
              onChange={(e) => setQty(e.target.value.replace(',', '.'))}
            />
          </Field>
          <Field label={t('care.fields.unit')} error={err('unit')}>
            <Select value={unit} onChange={(e) => setUnit(e.target.value as FeedUnit)}>
              {FEED_UNITS.map((u) => (
                <option key={u} value={u}>
                  {t(`careUnits.${u}_label`)}
                </option>
              ))}
            </Select>
          </Field>
          <CostField
            value={cost}
            onChange={setCost}
            error={err('cost_rwf')}
            hint={t('care.feeding.costHint')}
          />
        </div>
        <SubmitButton size="sm" pending={save.isPending} pendingLabel={t('common.saving')}>
          {t('care.save')}
        </SubmitButton>
      </form>
    </div>
  )
}

function ProductionTab({ target, minDate, maxDate }: TabProps) {
  const { t, i18n } = useTranslation()
  const { farm } = useFarmContext()
  const records = useCareRecords(farm.id, 'production', target)
  const { save, setLocal, errors, err } = useCareForm('production')
  const [date, setDate] = useState(maxDate ?? kigaliToday())
  const [product, setProduct] = useState<Product>(target.kind === 'batch' ? 'eggs' : 'milk')
  const [qty, setQty] = useState('')
  const [unit, setUnit] = useState<ProductUnit>(UNITS_FOR_PRODUCT[product][0])

  function chooseProduct(next: Product) {
    setProduct(next)
    if (!UNITS_FOR_PRODUCT[next].includes(unit)) setUnit(UNITS_FOR_PRODUCT[next][0])
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const missing: Record<string, string> = {}
    if (!isPositiveDecimal(qty)) missing.quantity = t('crops.form.quantityInvalid')
    setLocal(missing)
    if (Object.keys(missing).length > 0) return
    save.mutate(
      { ...targetBody(target), date, product, quantity: qty.trim(), unit },
      { onSuccess: () => setQty('') },
    )
  }

  return (
    <div className="space-y-4">
      <CareList
        kind="production"
        records={records}
        emptyLabel={t('care.production.empty')}
        render={(r) => (
          <p className="font-medium">
            {t(`products.${r.product}`)}: {quantity(r.quantity, r.unit, t, i18n.language)}
          </p>
        )}
      />
      <form
        onSubmit={submit}
        noValidate
        className="space-y-3 border-t pt-4"
        aria-labelledby="add-production"
      >
        <h3 id="add-production" className="font-medium">
          {t('care.production.add')}
        </h3>
        {errors.form && <Alert variant="error">{errors.form}</Alert>}
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label={t('care.production.product')} error={err('product')}>
            <Select value={product} onChange={(e) => chooseProduct(e.target.value as Product)}>
              {PRODUCTS.map((p) => (
                <option key={p} value={p}>
                  {t(`products.${p}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('care.fields.quantity')} error={err('quantity')}>
            <Input
              inputMode="decimal"
              value={qty}
              onChange={(e) => setQty(e.target.value.replace(',', '.'))}
            />
          </Field>
          <Field label={t('care.fields.unit')} error={err('unit')}>
            <Select value={unit} onChange={(e) => setUnit(e.target.value as ProductUnit)}>
              {UNITS_FOR_PRODUCT[product].map((u) => (
                <option key={u} value={u}>
                  {t(`careUnits.${u}_label`)}
                </option>
              ))}
            </Select>
          </Field>
          <DateField
            value={date}
            onChange={setDate}
            error={err('date')}
            minDate={minDate}
            maxDate={maxDate}
          />
        </div>
        <SubmitButton size="sm" pending={save.isPending} pendingLabel={t('common.saving')}>
          {t('care.save')}
        </SubmitButton>
      </form>
    </div>
  )
}

function BreedingTab({
  animal,
  minDate,
  maxDate,
}: {
  animal: Animal
  minDate?: string
  maxDate?: string
}) {
  const { t, i18n } = useTranslation()
  const { farm } = useFarmContext()
  const target = { kind: 'animal' as const, id: animal.id }
  const records = useCareRecords(farm.id, 'breeding', target)
  const males = useAnimals(farm.id, {
    status: 'all',
    sex: 'male',
    species: animal.species.id,
    page_size: 100,
  })
  const { save, setLocal, errors, err } = useCareForm('breeding')
  const [date, setDate] = useState(maxDate ?? kigaliToday())
  const [method, setMethod] = useState<(typeof BREEDING_METHODS)[number]>('natural')
  const [sire, setSire] = useState<number | null>(null)
  const [sireDetails, setSireDetails] = useState('')
  const [expected, setExpected] = useState('')
  const lang = i18n.language

  function submit(event: FormEvent) {
    event.preventDefault()
    const missing: Record<string, string> = {}
    if (expected && expected <= date) missing.expected_birth_date = t('care.breeding.expectedAfter')
    setLocal(missing)
    if (Object.keys(missing).length > 0) return
    save.mutate(
      {
        animal: animal.id,
        date,
        method,
        sire,
        sire_details: sireDetails.trim(),
        ...(expected ? { expected_birth_date: expected } : {}),
      },
      {
        onSuccess: () => {
          setSire(null)
          setSireDetails('')
          setExpected('')
        },
      },
    )
  }

  return (
    <div className="space-y-4">
      <CareList
        kind="breeding"
        records={records}
        emptyLabel={t('care.breeding.empty')}
        render={(r) => (
          <>
            <p className="font-medium">
              {t(`breedingMethods.${r.method}`)}
              {r.sire ? ` · #${r.sire.tag}` : r.sire_details ? ` · ${r.sire_details}` : ''}
            </p>
            <p className="text-muted-foreground text-xs">
              {r.outcome === 'pending'
                ? r.expected_birth_date
                  ? t('care.breeding.expected', {
                      date: formatCalendarDate(r.expected_birth_date, lang),
                    })
                  : t('breedingOutcomes.pending')
                : `${t(`breedingOutcomes.${r.outcome}`)}${r.outcome_date ? ` · ${formatCalendarDate(r.outcome_date, lang)}` : ''}${r.offspring_count ? ` · ${t('care.breeding.offspring', { count: r.offspring_count })}` : ''}`}
            </p>
            {r.outcome === 'pending' && <OutcomeForm recordId={r.id} minDate={r.date} />}
          </>
        )}
      />
      <form
        onSubmit={submit}
        noValidate
        className="space-y-3 border-t pt-4"
        aria-labelledby="add-breeding"
      >
        <h3 id="add-breeding" className="font-medium">
          {t('care.breeding.add')}
        </h3>
        {errors.form && <Alert variant="error">{errors.form}</Alert>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('care.breeding.method')} error={err('method')}>
            <Select
              value={method}
              onChange={(e) => setMethod(e.target.value as (typeof BREEDING_METHODS)[number])}
            >
              {BREEDING_METHODS.map((m) => (
                <option key={m} value={m}>
                  {t(`breedingMethods.${m}`)}
                </option>
              ))}
            </Select>
          </Field>
          <DateField
            value={date}
            onChange={setDate}
            error={err('date')}
            minDate={minDate}
            maxDate={maxDate}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label={t('care.breeding.sire')}
            optional={t('common.optional')}
            error={err('sire')}
          >
            <Select
              value={sire ?? ''}
              onChange={(e) => setSire(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">{t('care.breeding.noSire')}</option>
              {(males.data?.results ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  #{m.tag}
                  {m.name ? ` (${m.name})` : ''}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={t('care.breeding.sireDetails')}
            optional={t('common.optional')}
            hint={t('care.breeding.sireDetailsHint')}
            error={err('sire_details')}
          >
            <Input
              maxLength={120}
              value={sireDetails}
              onChange={(e) => setSireDetails(e.target.value)}
            />
          </Field>
        </div>
        <Field
          label={t('care.breeding.expectedLabel')}
          optional={t('common.optional')}
          hint={animal.species.name && t('care.breeding.expectedHint')}
          error={err('expected_birth_date')}
          className="max-w-xs"
        >
          <Input
            type="date"
            min={date}
            value={expected}
            onChange={(e) => setExpected(e.target.value)}
          />
        </Field>
        <SubmitButton size="sm" pending={save.isPending} pendingLabel={t('common.saving')}>
          {t('care.save')}
        </SubmitButton>
      </form>
    </div>
  )
}

function OutcomeForm({ recordId, minDate }: { recordId: number; minDate: string }) {
  const { t } = useTranslation()
  const { farm } = useFarmContext()
  const save = useSaveCare(farm.id, 'breeding')
  const [outcome, setOutcome] = useState<BreedingOutcome>('born')
  const [date, setDate] = useState(kigaliToday())
  const [count, setCount] = useState('1')
  const errors = toFormErrors(save.error, t)

  return (
    <form
      noValidate
      aria-label={t('care.breeding.recordOutcome')}
      className="mt-2 flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate({
          id: recordId,
          outcome,
          outcome_date: date,
          ...(outcome === 'born' ? { offspring_count: Number(count) || 1 } : {}),
        })
      }}
    >
      <label className="text-xs">
        <span className="sr-only">{t('care.breeding.outcome')}</span>
        <Select
          className="h-9 w-40"
          value={outcome}
          onChange={(e) => setOutcome(e.target.value as BreedingOutcome)}
        >
          {BREEDING_OUTCOMES.filter((o) => o !== 'pending').map((o) => (
            <option key={o} value={o}>
              {t(`breedingOutcomes.${o}`)}
            </option>
          ))}
        </Select>
      </label>
      <label className="text-xs">
        <span className="sr-only">{t('care.breeding.outcomeDate')}</span>
        <Input
          type="date"
          className="h-9 w-40"
          min={minDate}
          max={kigaliToday()}
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </label>
      {outcome === 'born' && (
        <label className="text-xs">
          <span className="sr-only">{t('care.breeding.offspringLabel')}</span>
          <Input
            inputMode="numeric"
            className="h-9 w-16"
            value={count}
            onChange={(e) => setCount(e.target.value.replace(/\D/g, ''))}
          />
        </label>
      )}
      <Button type="submit" size="sm" variant="outline" disabled={save.isPending}>
        {t('care.breeding.saveOutcome')}
      </Button>
      {(errors.form || Object.values(errors.fields)[0]) && (
        <p className="text-destructive basis-full text-xs">
          {errors.form ?? Object.values(errors.fields)[0]}
        </p>
      )}
    </form>
  )
}
