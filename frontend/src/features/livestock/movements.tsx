import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { LoadingState } from '@/components/ui/loading'
import { LoadError } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { useFarmContext } from '@/features/farms/farmContext'
import { isValidAmount } from '@/features/finance/api'
import { toFormErrors } from '@/lib/errors'
import { formatCalendarDate, formatRWF, kigaliToday } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  PRICED_TYPES,
  WORKER_TYPES,
  useDeleteMovement,
  useMovements,
  useRecordMovement,
  type MovementType,
} from './api'

type Target = { kind: 'animals' | 'batches'; id: number }

/** Form to record a movement. `types` lists what this target accepts; workers get a subset. */
export function MovementForm({
  target,
  types,
  minDate,
  title,
}: {
  target: Target
  types: readonly MovementType[]
  minDate?: string
  title: string
}) {
  const { t } = useTranslation()
  const { farm, canEdit } = useFarmContext()
  const record = useRecordMovement(farm.id, target)
  const allowed = canEdit ? types : types.filter((type) => WORKER_TYPES.includes(type))
  const [type, setType] = useState<MovementType | ''>('')
  const [date, setDate] = useState(kigaliToday())
  const [count, setCount] = useState('1')
  const [direction, setDirection] = useState<'increase' | 'decrease'>('decrease')
  const [price, setPrice] = useState('')
  const [notes, setNotes] = useState('')
  const [local, setLocal] = useState<Record<string, string>>({})
  const errors = toFormErrors(record.error, t)
  const err = (f: string) => local[f] ?? errors.fields[f]
  const isBatch = target.kind === 'batches'
  const priced = canEdit && type !== '' && PRICED_TYPES.includes(type)

  if (allowed.length === 0) return null

  function submit(event: FormEvent) {
    event.preventDefault()
    const missing: Record<string, string> = {}
    if (!type) missing.movement_type = t('errors.required')
    if (isBatch && !/^\d+$/.test(count.trim()))
      missing.count = t('livestock.movements.countInvalid')
    if (isBatch && Number(count) < 1) missing.count = t('livestock.movements.countInvalid')
    if (priced && price.trim() && !isValidAmount(price))
      missing.price_rwf = t('finance.form.amountInvalid')
    setLocal(missing)
    if (Object.keys(missing).length > 0 || !type) return
    record.mutate(
      {
        movement_type: type,
        date,
        notes: notes.trim(),
        ...(isBatch ? { count: Number(count) } : {}),
        ...(type === 'correction' ? { direction } : {}),
        ...(priced && price.trim() ? { price_rwf: price.trim() } : {}),
      },
      {
        onSuccess: () => {
          setType('')
          setCount('1')
          setPrice('')
          setNotes('')
        },
      },
    )
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3" aria-labelledby="movement-form-title">
      <h3 id="movement-form-title" className="font-medium">
        {title}
      </h3>
      {errors.form && <Alert variant="error">{errors.form}</Alert>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('livestock.movements.type')} error={err('movement_type')}>
          <Select value={type} onChange={(e) => setType(e.target.value as MovementType)}>
            <option value="">{t('common.choose')}</option>
            {allowed.map((value) => (
              <option key={value} value={value}>
                {t(`movementTypes.${value}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('livestock.movements.date')} error={err('date')}>
          <Input
            type="date"
            min={minDate}
            max={kigaliToday()}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
      </div>
      {isBatch && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('livestock.movements.count')} error={err('count')}>
            <Input
              inputMode="numeric"
              value={count}
              onChange={(e) => setCount(e.target.value.replace(/\D/g, ''))}
            />
          </Field>
          {type === 'correction' && (
            <Field label={t('livestock.movements.direction')} error={err('direction')}>
              <Select
                value={direction}
                onChange={(e) => setDirection(e.target.value as 'increase' | 'decrease')}
              >
                <option value="decrease">{t('livestock.movements.decrease')}</option>
                <option value="increase">{t('livestock.movements.increase')}</option>
              </Select>
            </Field>
          )}
        </div>
      )}
      {priced && (
        <Field
          label={t(
            type === 'sale' ? 'livestock.movements.salePrice' : 'livestock.movements.purchasePrice',
          )}
          optional={t('common.optional')}
          hint={t('livestock.movements.priceHint')}
          error={err('price_rwf')}
          className="max-w-xs"
        >
          <Input
            inputMode="decimal"
            autoComplete="off"
            value={price}
            onChange={(e) => setPrice(e.target.value.replace(/[\s,]/g, ''))}
          />
        </Field>
      )}
      <Field
        label={t('livestock.movements.notes')}
        optional={t('common.optional')}
        error={err('notes')}
      >
        <Input maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <SubmitButton size="sm" pending={record.isPending} pendingLabel={t('common.saving')}>
        {t('livestock.movements.submit')}
      </SubmitButton>
    </form>
  )
}

/** Movement history; owners/managers can remove entries (with a confirmation). */
export function MovementHistory({
  target,
  removable,
}: {
  target: Target
  removable: (id: number) => boolean
}) {
  const { t, i18n } = useTranslation()
  const { farm, canEdit } = useFarmContext()
  const movements = useMovements(farm.id, target)
  const remove = useDeleteMovement(farm.id, target)
  const lang = i18n.language

  return (
    <div className="space-y-3">
      {movements.isPending && <LoadingState shape="lines" label={t('common.loading')} />}
      {movements.isError && <LoadError onRetry={() => void movements.refetch()} />}
      {remove.isError && <Alert variant="error">{toFormErrors(remove.error, t).form}</Alert>}
      {movements.data && (
        <ul className="divide-y rounded-md border">
          {movements.data.results.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3 text-sm">
              <span className="text-muted-foreground w-28 shrink-0">
                {formatCalendarDate(m.date, lang)}
              </span>
              <span className="min-w-0 flex-1 basis-40">
                <span className="font-medium">{t(`movementTypes.${m.movement_type}`)}</span>
                {target.kind === 'batches' && (
                  <span
                    className={cn(
                      'ml-2 font-semibold tabular-nums',
                      m.count_change > 0 ? 'text-success' : 'text-destructive',
                    )}
                  >
                    {m.count_change > 0 ? '+' : '−'}
                    {m.count}
                  </span>
                )}
                {m.notes && (
                  <span className="text-muted-foreground block text-xs break-words">{m.notes}</span>
                )}
              </span>
              {m.price_rwf && <span className="tabular-nums">{formatRWF(m.price_rwf, lang)}</span>}
              {canEdit && removable(m.id) && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={remove.isPending}
                  aria-label={t('livestock.movements.removeNamed', {
                    type: t(`movementTypes.${m.movement_type}`),
                    date: formatCalendarDate(m.date, lang),
                  })}
                  onClick={() => {
                    const message = m.price_rwf
                      ? t('livestock.movements.removeConfirmPrice')
                      : t('livestock.movements.removeConfirm')
                    if (window.confirm(message)) remove.mutate(m.id)
                  }}
                >
                  {t('livestock.movements.remove')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
