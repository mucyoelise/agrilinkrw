import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { filterControlClass, filterLabelClass } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { serverLabel } from '@/i18n/serverNames'
import { formatCalendarDate, formatRWF } from '@/lib/format'
import { cn } from '@/lib/utils'

import { originPath, type FinancialSummary, type Transaction, type TransactionKind } from './api'
import { KINDS, PERIODS, type Period } from './periods'

export function PeriodSelect({
  value,
  onChange,
}: {
  value: Period
  onChange: (value: string | null) => void
}) {
  const { t } = useTranslation()
  return (
    <label className={filterLabelClass}>
      <span className="text-muted-foreground">{t('finance.period')}</span>
      <Select
        className={cn(filterControlClass, 'sm:w-48')}
        value={value}
        onChange={(e) => onChange(e.target.value === 'last30' ? null : e.target.value)}
      >
        {PERIODS.map((p) => (
          <option key={p} value={p}>
            {t(`finance.periods.${p}`)}
          </option>
        ))}
      </Select>
    </label>
  )
}

export function KindTabs({
  value,
  onChange,
}: {
  value: (typeof KINDS)[number]
  onChange: (value: string | null) => void
}) {
  const { t } = useTranslation()
  return (
    <div
      role="tablist"
      aria-label={t('finance.kindLabel')}
      className="bg-muted flex w-fit rounded-md p-1"
    >
      {KINDS.map((k) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={value === k}
          onClick={() => onChange(k === 'all' ? null : k)}
          className={cn(
            'min-h-9 rounded px-3 text-sm font-medium',
            value === k ? 'bg-card shadow-sm' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {t(`finance.kinds.${k}`)}
        </button>
      ))}
    </div>
  )
}

export function TransactionRow({
  farmId,
  farmName,
  txn,
  pending,
  onVoid,
}: {
  farmId: number
  farmName?: string
  txn: Transaction
  pending: boolean
  onVoid: (txn: Transaction) => void
}) {
  const { t, i18n } = useTranslation()
  return (
    <li className="flex flex-wrap items-center gap-3 p-3">
      <div className="min-w-0 flex-1 basis-48">
        <p className="font-medium">{t(`transactionCategories.${txn.category}`)}</p>
        <p className="text-muted-foreground text-xs">
          {farmName && `${farmName} · `}
          {formatCalendarDate(txn.date, i18n.language)}
          {txn.origin
            ? ` · ${txn.origin.kind === 'batch' ? txn.origin.label : serverLabel(txn.origin.label)}`
            : txn.planting_cycle
              ? ` · ${serverLabel(txn.planting_cycle.label)}`
              : txn.plot && ` · ${txn.plot.name}`}
          {txn.description && ` · ${txn.description}`}
        </p>
      </div>
      <p
        className={cn(
          'font-semibold tabular-nums',
          txn.kind === 'income' ? 'text-success' : 'text-foreground',
        )}
      >
        <span className="sr-only">{t(`finance.kinds.${txn.kind}`)}: </span>
        {txn.kind === 'income' ? '+' : '−'} {formatRWF(txn.amount_rwf, i18n.language)}
      </p>
      {txn.source !== 'manual' ? (
        <Link
          to={originPath(farmId, txn)}
          className="text-muted-foreground hover:text-foreground text-xs underline underline-offset-4 hover:decoration-2"
          title={t('finance.linked.locked')}
        >
          {t(`finance.sources.${txn.source}`)}
        </Link>
      ) : (
        <div className="flex gap-1">
          <Link
            to={`/farms/${farmId}/finance/${txn.id}/edit`}
            className={buttonVariants({ variant: 'ghost', size: 'sm' })}
            aria-label={t('finance.editNamed', {
              amount: formatRWF(txn.amount_rwf, i18n.language),
            })}
          >
            {t('common.edit')}
          </Link>
          <Button
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() => onVoid(txn)}
            aria-label={t('finance.voidNamed', {
              amount: formatRWF(txn.amount_rwf, i18n.language),
            })}
          >
            {t('finance.void')}
          </Button>
        </div>
      )}
    </li>
  )
}

export function SummaryCards({ summary }: { summary: FinancialSummary }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const net = Number(summary.net)
  const range =
    summary.date_from && summary.date_to
      ? t('finance.rangeLabel', {
          from: formatCalendarDate(summary.date_from, lang),
          to: formatCalendarDate(summary.date_to, lang),
        })
      : ''

  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-sm">{range}</p>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 [&>:last-child]:max-sm:col-span-2">
        <Stat label={t('finance.income')} value={formatRWF(summary.income, lang)} tone="success" />
        <Stat label={t('finance.expense')} value={formatRWF(summary.expense, lang)} />
        <Stat
          label={t('finance.net')}
          value={formatRWF(summary.net, lang)}
          tone={net < 0 ? 'destructive' : net > 0 ? 'success' : undefined}
        />
      </dl>
      {summary.by_category.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {(['income', 'expense'] as const).map((kind) => (
            <CategoryBreakdown key={kind} kind={kind} summary={summary} />
          ))}
        </div>
      )}
    </div>
  )
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone?: 'success' | 'destructive'
}) {
  return (
    <div className="bg-card min-w-0 rounded-lg border p-3 shadow-sm sm:p-4">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd
        className={cn(
          'mt-1 text-lg font-semibold break-words tabular-nums sm:text-2xl',
          tone === 'success' && 'text-success',
          tone === 'destructive' && 'text-destructive',
        )}
      >
        {value}
      </dd>
    </div>
  )
}

function CategoryBreakdown({
  kind,
  summary,
}: {
  kind: TransactionKind
  summary: FinancialSummary
}) {
  const { t, i18n } = useTranslation()
  const rows = summary.by_category.filter((row) => row.kind === kind)
  const total = Number(kind === 'income' ? summary.income : summary.expense)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t(`finance.byCategory.${kind}`)}</CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t('finance.byCategory.none')}</p>
        ) : (
          <ul className="space-y-3">
            {rows.map((row) => {
              // Bar width is display-only; amounts shown are the API's exact decimals.
              const share = total > 0 ? Math.round((Number(row.total) / total) * 100) : 0
              return (
                <li key={row.category} className="text-sm">
                  <div className="flex justify-between gap-2">
                    <span>{t(`transactionCategories.${row.category}`)}</span>
                    <span className="tabular-nums">{formatRWF(row.total, i18n.language)}</span>
                  </div>
                  <div
                    className="bg-muted mt-1 h-2 overflow-hidden rounded-full"
                    aria-hidden="true"
                  >
                    <div
                      className={cn(
                        'h-full rounded-full',
                        kind === 'income' ? 'bg-progress' : 'bg-warning',
                      )}
                      style={{ width: `${share}%` }}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
