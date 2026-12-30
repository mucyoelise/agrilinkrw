import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { LoadingState } from '@/components/ui/loading'
import { LoadError } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { toFormErrors } from '@/lib/errors'
import { formatKigaliDateTime } from '@/lib/format'

import { unitAmount, useRecordStock, useStock, type MyListing } from './api'

const SIGNED_DECIMAL = /^-?\d+(\.\d{1,3})?$/

/** The listing's stock ledger: every change to its available quantity, newest first. */
export function StockPanel({ listing }: { listing: MyListing }) {
  const { t, i18n } = useTranslation()
  const history = useStock(listing.id)
  const record = useRecordStock(listing.id)
  const [kind, setKind] = useState<'restock' | 'adjustment'>('restock')
  const [change, setChange] = useState('')
  const [note, setNote] = useState('')
  const [local, setLocal] = useState<string | undefined>()
  const errors = toFormErrors(record.error, t)
  const unitLabel = t(`listingUnits.${listing.unit}`)

  function submit(event: FormEvent) {
    event.preventDefault()
    const value = change.trim()
    if (!SIGNED_DECIMAL.test(value) || Number(value) === 0) {
      setLocal(t('crops.form.quantityInvalid'))
      return
    }
    setLocal(undefined)
    record.mutate(
      { kind, quantity_change: value, note: note.trim() },
      {
        onSuccess: () => {
          setChange('')
          setNote('')
        },
      },
    )
  }

  return (
    <section
      aria-labelledby="stock-title"
      className="bg-card space-y-3 rounded-lg border p-4 shadow-sm"
    >
      <div>
        <h2 id="stock-title" className="font-bold">
          {t('market.stock.title')}
        </h2>
        <p className="text-muted-foreground text-sm">{t('market.stock.description')}</p>
        <p className="mt-1 font-medium">
          {t('market.stock.available', {
            amount: unitAmount(listing.quantity, listing.unit, t, i18n.language),
          })}
        </p>
      </div>
      <form onSubmit={submit} noValidate className="space-y-3">
        {errors.form && <Alert variant="error">{errors.form}</Alert>}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t('market.stock.kind')}>
            <Select
              value={kind}
              onChange={(e) => setKind(e.target.value as 'restock' | 'adjustment')}
            >
              <option value="restock">{t('stockKinds.restock')}</option>
              <option value="adjustment">{t('stockKinds.adjustment')}</option>
            </Select>
          </Field>
          <Field
            label={t('market.stock.change', { unit: unitLabel })}
            hint={t('market.stock.changeHint')}
            error={local ?? errors.fields.quantity_change ?? errors.fields.quantity}
          >
            <Input
              inputMode="decimal"
              value={change}
              onChange={(e) => setChange(e.target.value.replace(',', '.'))}
            />
          </Field>
          <Field
            label={t('market.stock.note')}
            optional={t('common.optional')}
            error={errors.fields.note}
          >
            <Input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
        <SubmitButton pending={record.isPending} pendingLabel={t('common.saving')}>
          {t('market.stock.record')}
        </SubmitButton>
      </form>
      {history.isPending && <LoadingState shape="lines" label={t('common.loading')} />}
      {history.isError && <LoadError onRetry={() => void history.refetch()} />}
      {history.data?.count === 0 && (
        <p className="text-muted-foreground text-sm">{t('market.stock.empty')}</p>
      )}
      {history.data && history.data.count > 0 && (
        <ul className="divide-y rounded-md border text-sm">
          {history.data.results.map((m) => {
            const value = Number(m.quantity_change)
            return (
              <li key={m.id} className="flex flex-wrap items-baseline justify-between gap-2 p-2">
                <span className="min-w-0 break-words">
                  {t(`stockKinds.${m.kind}`)}
                  {m.order && (
                    <>
                      {' · '}
                      <Link
                        to={`/market/orders/${m.order}`}
                        className="text-primary underline underline-offset-4 hover:decoration-2"
                      >
                        {t('market.stock.order', { id: m.order })}
                      </Link>
                    </>
                  )}
                  {m.note && !m.order && <span className="text-muted-foreground"> · {m.note}</span>}
                  <span className="text-muted-foreground block text-xs">
                    {formatKigaliDateTime(m.created_at, i18n.language)}
                  </span>
                </span>
                <span className="text-right tabular-nums">
                  <span className={value < 0 ? 'text-destructive' : 'text-success'}>
                    {value > 0 ? '+' : '−'}
                    {unitAmount(String(Math.abs(value)), listing.unit, t, i18n.language)}
                  </span>
                  <span className="text-muted-foreground block text-xs">
                    = {unitAmount(m.balance_after, listing.unit, t, i18n.language)}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
