import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { LoadingState } from '@/components/ui/loading'
import { LoadError, SectionHeader } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { useFarmContext } from '@/features/farms/farmContext'
import { cycleTitle, useCycles } from '@/features/crops/api'
import { usePlots } from '@/features/plots/api'
import { serverLabel } from '@/i18n/serverNames'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'
import { kigaliToday } from '@/lib/format'

import {
  CATEGORIES_BY_KIND,
  originPath,
  isValidAmount,
  useCreateTransaction,
  useTransaction,
  useUpdateTransaction,
  type Transaction,
  type TransactionCategory,
  type TransactionKind,
} from './api'

export function TransactionFormPage() {
  const { t } = useTranslation()
  const { farm, canSeeFinance } = useFarmContext()
  const txnId = Number(useParams().transactionId)
  const editing = Number.isInteger(txnId) && txnId > 0
  const txn = useTransaction(farm.id, canSeeFinance ? txnId : 0)

  if (!canSeeFinance) return <Alert variant="error">{t('finance.forbidden')}</Alert>
  if (editing && txn.isPending) return <LoadingState shape="form" label={t('common.loading')} />
  if (editing && txn.isError) {
    return isApiError(txn.error, 404) ? (
      <Alert variant="error">{t('records.notFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void txn.refetch()} />
    )
  }
  if (editing && txn.data && txn.data.source !== 'manual') {
    const origin = txn.data.origin
    return (
      <Alert variant="info" className="space-y-2">
        <p>{t('finance.linked.locked')}</p>
        {origin && (
          <Link
            to={originPath(farm.id, txn.data)}
            className="text-primary font-medium underline underline-offset-4 hover:decoration-2"
          >
            {t('finance.linked.open', {
              label: origin.kind === 'batch' ? origin.label : serverLabel(origin.label),
            })}
          </Link>
        )}
      </Alert>
    )
  }
  return <TransactionForm key={txn.data?.id ?? 'new'} txn={editing ? txn.data : undefined} />
}

/** Amount without trailing ".00" for editing ("15000.00" -> "15000", "15000.50" stays). */
function editableAmount(amount: string): string {
  return amount.endsWith('.00') ? amount.slice(0, -3) : amount
}

function TransactionForm({ txn }: { txn?: Transaction }) {
  const { t } = useTranslation()
  const { farm } = useFarmContext()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const plots = usePlots(farm.id)
  const cycles = useCycles(farm.id, { page_size: 100 })
  const create = useCreateTransaction(farm.id)
  const update = useUpdateTransaction(farm.id, txn?.id ?? 0)
  const mutation = txn ? update : create

  const [kind, setKind] = useState<TransactionKind>(
    txn?.kind ?? (params.get('kind') === 'income' ? 'income' : 'expense'),
  )
  const [category, setCategory] = useState<TransactionCategory | ''>(txn?.category ?? '')
  const [amount, setAmount] = useState(txn ? editableAmount(txn.amount_rwf) : '')
  const [date, setDate] = useState(txn?.date ?? kigaliToday())
  const [plot, setPlot] = useState<number | null>(txn?.plot?.id ?? null)
  const [cycle, setCycle] = useState<number | null>(
    txn ? (txn.planting_cycle?.id ?? null) : Number(params.get('cycle')) || null,
  )
  const [description, setDescription] = useState(txn?.description ?? '')
  const [local, setLocal] = useState<Record<string, string>>({})
  const errors = toFormErrors(mutation.error, t)
  const err = (field: string) => local[field] ?? errors.fields[field]
  const listUrl = `/farms/${farm.id}/finance`
  const categories: readonly TransactionCategory[] = CATEGORIES_BY_KIND[kind]
  const archivedPlot = txn?.plot?.archived ? txn.plot : null

  function chooseKind(next: TransactionKind) {
    setKind(next)
    if (category && !(CATEGORIES_BY_KIND[next] as readonly string[]).includes(category)) {
      setCategory('')
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const missing: Record<string, string> = {}
    if (!category) missing.category = t('errors.required')
    if (!amount.trim()) missing.amount_rwf = t('errors.required')
    else if (!isValidAmount(amount)) missing.amount_rwf = t('finance.form.amountInvalid')
    if (!date) missing.date = t('errors.required')
    setLocal(missing)
    if (Object.keys(missing).length > 0 || !category) return
    const input = {
      kind,
      category,
      amount_rwf: amount.trim(),
      date,
      description: description.trim(),
    }
    // With a planting cycle, the API files the entry under the cycle's plot.
    const placed = { ...input, planting_cycle: cycle, plot: cycle ? null : plot }
    const keepArchivedPlot = !cycle && archivedPlot && plot === archivedPlot.id
    const withPlot = keepArchivedPlot ? { ...input, planting_cycle: null } : placed
    const backTo = params.get('cycle') ? `/farms/${farm.id}/crops/${params.get('cycle')}` : listUrl
    const onSuccess = () => navigate(backTo)
    if (txn) update.mutate(withPlot, { onSuccess })
    else create.mutate(placed, { onSuccess })
  }

  const heading = txn
    ? t('finance.form.editTitle')
    : kind === 'income'
      ? t('finance.recordIncome')
      : t('finance.recordExpense')

  return (
    <div className="max-w-xl space-y-5">
      <SectionHeader title={heading} />
      <form onSubmit={submit} noValidate className="space-y-5">
        {errors.form && <Alert variant="error">{errors.form}</Alert>}

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t('finance.form.kind')}</legend>
          <div className="grid grid-cols-2 gap-2">
            {(['expense', 'income'] as const).map((value) => (
              <label
                key={value}
                className="has-[:checked]:border-primary has-[:checked]:bg-accent/50 flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm"
              >
                <input
                  type="radio"
                  name="kind"
                  className="accent-primary size-4"
                  checked={kind === value}
                  onChange={() => chooseKind(value)}
                />
                {t(`finance.kinds.${value}`)}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('finance.form.category')} error={err('category')}>
            <Select
              required
              value={category}
              onChange={(e) => setCategory(e.target.value as TransactionCategory)}
            >
              <option value="">{t('common.choose')}</option>
              {categories.map((value) => (
                <option key={value} value={value}>
                  {t(`transactionCategories.${value}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={t('finance.form.amount')}
            hint={t('finance.form.amountHint')}
            error={err('amount_rwf')}
          >
            <Input
              inputMode="decimal"
              autoComplete="off"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[\s,]/g, ''))}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('finance.form.date')} error={err('date')}>
            <Input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          {(cycles.data?.count ?? 0) > 0 && (
            <Field
              label={t('finance.form.cycle')}
              optional={t('common.optional')}
              hint={t('finance.form.cycleHint')}
              error={err('planting_cycle')}
            >
              <Select
                value={cycle ?? ''}
                onChange={(e) => setCycle(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">{t('finance.form.noCycle')}</option>
                {(cycles.data?.results ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {[cycleTitle(c), c.plot.name, c.season_label].filter(Boolean).join(' · ')}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {!cycle && (
            <Field
              label={t('finance.form.plot')}
              optional={t('common.optional')}
              error={err('plot')}
            >
              <Select
                value={plot ?? ''}
                onChange={(e) => setPlot(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">{t('finance.form.noPlot')}</option>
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
          )}
        </div>

        <Field
          label={t('finance.form.description')}
          optional={t('common.optional')}
          hint={t('finance.form.descriptionHint')}
          error={err('description')}
        >
          <Input
            maxLength={255}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>

        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton pending={mutation.isPending} pendingLabel={t('common.saving')}>
            {txn ? t('common.saveChanges') : t('finance.form.submit')}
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
