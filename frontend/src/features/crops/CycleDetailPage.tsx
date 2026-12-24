import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field } from '@/components/ui/field'
import { Input, Select } from '@/components/ui/input'
import { LoadingState } from '@/components/ui/loading'
import { LoadError } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { useCurrentUser } from '@/features/auth/api'
import { useFarmContext } from '@/features/farms/farmContext'
import { isValidAmount } from '@/features/finance/api'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'
import { formatCalendarDate, formatRWF, kigaliToday } from '@/lib/format'

import {
  CYCLE_STATUSES,
  HARVEST_UNITS,
  INPUT_TYPES,
  INPUT_UNITS,
  cycleTitle,
  isPositiveDecimal,
  useCycle,
  useCycleHarvests,
  useCycleInputs,
  useDeleteCycle,
  useDeleteHarvest,
  useDeleteInput,
  useSaveHarvest,
  useSaveInput,
  useUpdateCycle,
  type CycleStatus,
  type HarvestUnit,
  type InputType,
  type InputUnit,
  type PlantingCycle,
} from './api'
import { CycleStatusBadge, QuantityTotals, RecordedMoney } from './parts'

export function CycleDetailPage() {
  const { t } = useTranslation()
  const { farm } = useFarmContext()
  const cycleId = Number(useParams().cycleId)
  const cycle = useCycle(farm.id, cycleId)

  if (cycle.isPending) return <LoadingState shape="detail" label={t('common.loading')} />
  if (cycle.isError) {
    return isApiError(cycle.error, 404) ? (
      <Alert variant="error">{t('records.notFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void cycle.refetch()} />
    )
  }
  return <CycleDetail cycle={cycle.data} />
}

function CycleDetail({ cycle }: { cycle: PlantingCycle }) {
  const { t, i18n } = useTranslation()
  const { farm, canEdit } = useFarmContext()
  const navigate = useNavigate()
  const updateCycle = useUpdateCycle(farm.id, cycle.id)
  const deleteCycle = useDeleteCycle(farm.id)
  const lang = i18n.language
  const base = `/farms/${farm.id}/crops`
  const empty = cycle.input_count === 0 && cycle.harvest_count === 0
  const actionError = updateCycle.error ?? deleteCycle.error

  function onStatus(status: CycleStatus) {
    const closing = status === 'harvested' || status === 'failed'
    updateCycle.mutate({ status, ended_on: closing ? (cycle.ended_on ?? kigaliToday()) : null })
  }

  function onDelete() {
    if (!window.confirm(t('crops.detail.deleteConfirm', { title: cycleTitle(cycle) }))) return
    deleteCycle.mutate(cycle.id, { onSuccess: () => navigate(base, { replace: true }) })
  }

  const facts = [
    [t('crops.fields.plot'), cycle.plot.name],
    [t('crops.fields.season'), cycle.season_label || '—'],
    [t('crops.fields.planted'), formatCalendarDate(cycle.planting_date, lang)],
    [
      t('crops.fields.expectedHarvest'),
      cycle.expected_harvest_date ? formatCalendarDate(cycle.expected_harvest_date, lang) : '—',
    ],
    ...(cycle.ended_on
      ? [[t('crops.fields.endedOn'), formatCalendarDate(cycle.ended_on, lang)]]
      : []),
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            to={base}
            className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
          >
            ← {t('crops.title')}
          </Link>
          <h2 className="mt-1 text-xl font-bold break-words">{cycleTitle(cycle)}</h2>
          <div className="mt-2">
            <CycleStatusBadge status={cycle.status} />
          </div>
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">{t('crops.fields.status')}</span>
              <Select
                className="h-9 w-44"
                value={cycle.status}
                disabled={updateCycle.isPending}
                onChange={(e) => onStatus(e.target.value as CycleStatus)}
              >
                {CYCLE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t(`cycleStatuses.${s}`)}
                  </option>
                ))}
              </Select>
            </label>
            <Link
              to={`${base}/${cycle.id}/edit`}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              {t('common.edit')}
            </Link>
            {empty && (
              <Button variant="ghost" size="sm" onClick={onDelete} disabled={deleteCycle.isPending}>
                {t('common.delete')}
              </Button>
            )}
          </div>
        )}
      </div>
      {actionError && (
        <Alert variant="error">
          {toFormErrors(actionError, t).form ??
            Object.values(toFormErrors(actionError, t).fields)[0]}
        </Alert>
      )}

      <dl className="bg-card grid gap-3 rounded-lg border p-4 text-sm shadow-sm sm:grid-cols-3 lg:grid-cols-5">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground text-xs">{label}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      {cycle.notes && (
        <p className="text-muted-foreground text-sm whitespace-pre-line">{cycle.notes}</p>
      )}

      {cycle.finance && (
        <Card aria-labelledby="cycle-money">
          <CardHeader>
            <CardTitle id="cycle-money">{t('crops.money.title')}</CardTitle>
            <CardDescription>{t('crops.money.explain')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <RecordedMoney finance={cycle.finance} />
            <div className="flex flex-wrap gap-2">
              <Link
                to={`/farms/${farm.id}/finance/new?kind=income&cycle=${cycle.id}`}
                className={buttonVariants({ size: 'sm' })}
              >
                {t('crops.money.recordSale')}
              </Link>
              <Link
                to={`/farms/${farm.id}/finance/new?kind=expense&cycle=${cycle.id}`}
                className={buttonVariants({ size: 'sm', variant: 'outline' })}
              >
                {t('crops.money.recordCost')}
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <HarvestsSection cycle={cycle} />
        <InputsSection cycle={cycle} />
      </div>
      <p className="text-muted-foreground text-xs">
        {t('crops.detail.totalHarvested')}: <QuantityTotals totals={cycle.harvest_totals} />
      </p>
    </div>
  )
}

function HarvestsSection({ cycle }: { cycle: PlantingCycle }) {
  const { t, i18n } = useTranslation()
  const { farm, canEdit } = useFarmContext()
  const { data: me } = useCurrentUser()
  const harvests = useCycleHarvests(farm.id, cycle.id)
  const save = useSaveHarvest(farm.id, cycle.id)
  const remove = useDeleteHarvest(farm.id, cycle.id)
  const [date, setDate] = useState(
    kigaliToday() < cycle.planting_date ? cycle.planting_date : kigaliToday(),
  )
  const [quantity, setQuantity] = useState('')
  const [unit, setUnit] = useState<HarvestUnit>('kg')
  const [local, setLocal] = useState<Record<string, string>>({})
  const errors = toFormErrors(save.error, t)
  const err = (f: string) => local[f] ?? errors.fields[f]

  function submit(event: FormEvent) {
    event.preventDefault()
    const missing: Record<string, string> = {}
    if (!isPositiveDecimal(quantity)) missing.quantity = t('crops.form.quantityInvalid')
    if (!date) missing.date = t('errors.required')
    setLocal(missing)
    if (Object.keys(missing).length > 0) return
    save.mutate(
      { date, quantity: quantity.trim(), unit, notes: '' },
      { onSuccess: () => setQuantity('') },
    )
  }

  return (
    <Card aria-labelledby="harvests-title">
      <CardHeader>
        <CardTitle id="harvests-title">{t('crops.harvests.title')}</CardTitle>
        <CardDescription>{t('crops.harvests.description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {harvests.isPending && <LoadingState shape="lines" label={t('common.loading')} />}
        {harvests.isError && <LoadError onRetry={() => void harvests.refetch()} />}
        {remove.isError && <Alert variant="error">{toFormErrors(remove.error, t).form}</Alert>}
        {harvests.data?.count === 0 && (
          <p className="text-muted-foreground text-sm">{t('crops.harvests.empty')}</p>
        )}
        {harvests.data && harvests.data.count > 0 && (
          <ul className="divide-y rounded-md border">
            {harvests.data.results.map((h) => {
              const canChange = canEdit || h.created_by?.id === me?.id
              return (
                <li key={h.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
                  <span className="text-muted-foreground w-28 shrink-0">
                    {formatCalendarDate(h.date, i18n.language)}
                  </span>
                  <span className="flex-1 font-medium">
                    <QuantityTotals totals={[{ unit: h.unit, quantity: h.quantity }]} />
                  </span>
                  {canChange && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={remove.isPending}
                      aria-label={t('crops.harvests.deleteNamed', {
                        date: formatCalendarDate(h.date, i18n.language),
                      })}
                      onClick={() => {
                        if (window.confirm(t('crops.harvests.deleteConfirm'))) remove.mutate(h.id)
                      }}
                    >
                      {t('common.delete')}
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        <form
          onSubmit={submit}
          noValidate
          className="space-y-3 border-t pt-4"
          aria-labelledby="add-harvest"
        >
          <h3 id="add-harvest" className="font-medium">
            {t('crops.harvests.add')}
          </h3>
          {errors.form && <Alert variant="error">{errors.form}</Alert>}
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_8rem]">
            <Field label={t('crops.harvests.date')} error={err('date')}>
              <Input
                type="date"
                min={cycle.planting_date}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
            <Field label={t('crops.harvests.quantity')} error={err('quantity')}>
              <Input
                inputMode="decimal"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value.replace(',', '.'))}
              />
            </Field>
            <Field label={t('crops.harvests.unit')} error={err('unit')}>
              <Select value={unit} onChange={(e) => setUnit(e.target.value as HarvestUnit)}>
                {HARVEST_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {t(`harvestUnits.${u}_label`)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <SubmitButton size="sm" pending={save.isPending} pendingLabel={t('common.saving')}>
            {t('crops.harvests.submit')}
          </SubmitButton>
        </form>
      </CardContent>
    </Card>
  )
}

function InputsSection({ cycle }: { cycle: PlantingCycle }) {
  const { t, i18n } = useTranslation()
  const { farm, canEdit } = useFarmContext()
  const { data: me } = useCurrentUser()
  const inputs = useCycleInputs(farm.id, cycle.id)
  const save = useSaveInput(farm.id, cycle.id)
  const remove = useDeleteInput(farm.id, cycle.id)
  const [date, setDate] = useState(kigaliToday())
  const [inputType, setInputType] = useState<InputType | ''>('')
  const [product, setProduct] = useState('')
  const [quantity, setQuantity] = useState('')
  const [unit, setUnit] = useState<InputUnit>('kg')
  const [cost, setCost] = useState('')
  const [local, setLocal] = useState<Record<string, string>>({})
  const errors = toFormErrors(save.error, t)
  const err = (f: string) => local[f] ?? errors.fields[f]
  const lang = i18n.language

  function submit(event: FormEvent) {
    event.preventDefault()
    const missing: Record<string, string> = {}
    if (!inputType) missing.input_type = t('errors.required')
    if (!product.trim()) missing.product_name = t('errors.required')
    if (!isPositiveDecimal(quantity)) missing.quantity = t('crops.form.quantityInvalid')
    if (cost.trim() && !isValidAmount(cost)) missing.cost_rwf = t('finance.form.amountInvalid')
    setLocal(missing)
    if (Object.keys(missing).length > 0 || !inputType) return
    save.mutate(
      {
        date,
        input_type: inputType,
        product_name: product.trim(),
        quantity: quantity.trim(),
        unit,
        notes: '',
        ...(canEdit && cost.trim() ? { cost_rwf: cost.trim() } : {}),
      },
      {
        onSuccess: () => {
          setProduct('')
          setQuantity('')
          setCost('')
        },
      },
    )
  }

  return (
    <Card aria-labelledby="inputs-title">
      <CardHeader>
        <CardTitle id="inputs-title">{t('crops.inputs.title')}</CardTitle>
        <CardDescription>
          {canEdit ? t('crops.inputs.description') : t('crops.inputs.descriptionWorker')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {inputs.isPending && <LoadingState shape="lines" label={t('common.loading')} />}
        {inputs.isError && <LoadError onRetry={() => void inputs.refetch()} />}
        {remove.isError && <Alert variant="error">{toFormErrors(remove.error, t).form}</Alert>}
        {inputs.data?.count === 0 && (
          <p className="text-muted-foreground text-sm">{t('crops.inputs.empty')}</p>
        )}
        {inputs.data && inputs.data.count > 0 && (
          <ul className="divide-y rounded-md border">
            {inputs.data.results.map((item) => {
              const canChange = canEdit || (item.created_by?.id === me?.id && !item.cost_rwf)
              return (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3 text-sm"
                >
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="font-medium break-words">{item.product_name}</p>
                    <p className="text-muted-foreground text-xs">
                      {formatCalendarDate(item.date, lang)} · {t(`inputTypes.${item.input_type}`)} ·{' '}
                      {Number(item.quantity)} {t(`inputUnits.${item.unit}`)}
                    </p>
                  </div>
                  {canEdit && (
                    <span className="tabular-nums">
                      {item.cost_rwf ? formatRWF(item.cost_rwf, lang) : t('crops.inputs.noCost')}
                    </span>
                  )}
                  {canChange && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={remove.isPending}
                      aria-label={t('crops.inputs.deleteNamed', { name: item.product_name })}
                      onClick={() => {
                        const message = item.cost_rwf
                          ? t('crops.inputs.deleteConfirmCost', { name: item.product_name })
                          : t('crops.inputs.deleteConfirm', { name: item.product_name })
                        if (window.confirm(message)) remove.mutate(item.id)
                      }}
                    >
                      {t('common.delete')}
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        )}

        <form
          onSubmit={submit}
          noValidate
          className="space-y-3 border-t pt-4"
          aria-labelledby="add-input"
        >
          <h3 id="add-input" className="font-medium">
            {t('crops.inputs.add')}
          </h3>
          {errors.form && <Alert variant="error">{errors.form}</Alert>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('crops.inputs.type')} error={err('input_type')}>
              <Select value={inputType} onChange={(e) => setInputType(e.target.value as InputType)}>
                <option value="">{t('common.choose')}</option>
                {INPUT_TYPES.map((v) => (
                  <option key={v} value={v}>
                    {t(`inputTypes.${v}`)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('crops.inputs.product')} error={err('product_name')}>
              <Input maxLength={120} value={product} onChange={(e) => setProduct(e.target.value)} />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_8rem_1fr]">
            <Field label={t('crops.inputs.quantity')} error={err('quantity')}>
              <Input
                inputMode="decimal"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value.replace(',', '.'))}
              />
            </Field>
            <Field label={t('crops.inputs.unit')} error={err('unit')}>
              <Select value={unit} onChange={(e) => setUnit(e.target.value as InputUnit)}>
                {INPUT_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {t(`inputUnits.${u}`)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('crops.inputs.date')} error={err('date')}>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
          </div>
          {canEdit && (
            <Field
              label={t('crops.inputs.cost')}
              optional={t('common.optional')}
              hint={t('crops.inputs.costHint')}
              error={err('cost_rwf')}
              className="max-w-xs"
            >
              <Input
                inputMode="decimal"
                autoComplete="off"
                value={cost}
                onChange={(e) => setCost(e.target.value.replace(/[\s,]/g, ''))}
              />
            </Field>
          )}
          <SubmitButton size="sm" pending={save.isPending} pendingLabel={t('common.saving')}>
            {t('crops.inputs.submit')}
          </SubmitButton>
        </form>
      </CardContent>
    </Card>
  )
}
