import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select } from '@/components/ui/input'
import { LoadingState } from '@/components/ui/spinner'
import { EmptyState, LoadError, Pager, SectionHeader } from '@/components/ui/states'
import { useFarmContext } from '@/features/farms/farmContext'
import { toFormErrors } from '@/lib/errors'
import { formatCalendarDate, formatRWF, kigaliToday } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  originPath,
  useFinancialSummary,
  useTransactions,
  useVoidTransaction,
  type FinancialSummary,
  type Transaction,
  type TransactionKind,
} from './api'
import { PERIODS, periodRange, type Period } from './periods'

const KINDS = ['all', 'income', 'expense'] as const

const PAGE_SIZE = 20

export function FinancePage() {
  const { t } = useTranslation()
  const { canSeeFinance } = useFarmContext()
  if (!canSeeFinance) return <Alert variant="error">{t('finance.forbidden')}</Alert>
  return <FinanceOverview />
}

function FinanceOverview() {
  const { t, i18n } = useTranslation()
  const { farm } = useFarmContext()
  const [params, setParams] = useSearchParams()
  const period: Period = PERIODS.find((p) => p === params.get('period')) ?? 'last30'
  const kindParam = KINDS.find((k) => k === params.get('kind')) ?? 'all'
  const kind: TransactionKind | undefined = kindParam === 'all' ? undefined : kindParam
  const page = Math.max(1, Number(params.get('page')) || 1)
  const range = periodRange(period, kigaliToday())
  const summary = useFinancialSummary(farm.id, range)
  const transactions = useTransactions(farm.id, { ...range, kind, page })
  const voidTxn = useVoidTransaction(farm.id)

  function update(next: Record<string, string | null>) {
    const merged = new URLSearchParams(params)
    for (const [key, value] of Object.entries(next)) {
      if (value === null) merged.delete(key)
      else merged.set(key, value)
    }
    if (!('page' in next)) merged.delete('page')
    setParams(merged, { replace: true })
  }

  function onVoid(txn: Transaction) {
    const amount = formatRWF(txn.amount_rwf, i18n.language)
    if (!window.confirm(t('finance.voidConfirm', { amount }))) return
    voidTxn.mutate(txn.id)
  }

  const newBase = `/farms/${farm.id}/finance/new`

  return (
    <div className="space-y-5">
      <SectionHeader
        title={t('finance.title')}
        description={t('finance.description')}
        actions={
          <>
            <Link to={`${newBase}?kind=expense`} className={buttonVariants()}>
              {t('finance.recordExpense')}
            </Link>
            <Link to={`${newBase}?kind=income`} className={buttonVariants({ variant: 'outline' })}>
              {t('finance.recordIncome')}
            </Link>
          </>
        }
      />

      <label className="flex w-fit items-center gap-2 text-sm">
        <span className="text-muted-foreground">{t('finance.period')}</span>
        <Select
          className="h-9 w-48"
          value={period}
          onChange={(e) => update({ period: e.target.value === 'last30' ? null : e.target.value })}
        >
          {PERIODS.map((p) => (
            <option key={p} value={p}>
              {t(`finance.periods.${p}`)}
            </option>
          ))}
        </Select>
      </label>

      {summary.isPending && <LoadingState label={t('common.loading')} />}
      {summary.isError && <LoadError onRetry={() => void summary.refetch()} />}
      {summary.data && <SummaryCards summary={summary.data} />}

      <div className="space-y-3">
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
              aria-selected={kindParam === k}
              onClick={() => update({ kind: k === 'all' ? null : k })}
              className={cn(
                'min-h-9 rounded px-3 text-sm font-medium',
                kindParam === k
                  ? 'bg-card shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t(`finance.kinds.${k}`)}
            </button>
          ))}
        </div>

        {voidTxn.isError && <Alert variant="error">{toFormErrors(voidTxn.error, t).form}</Alert>}
        {transactions.isPending && <LoadingState label={t('common.loading')} />}
        {transactions.isError && <LoadError onRetry={() => void transactions.refetch()} />}
        {transactions.data?.count === 0 && (
          <EmptyState title={t('finance.empty.title')} body={t('finance.empty.body')} />
        )}
        {transactions.data && transactions.data.count > 0 && (
          <>
            <ul className="bg-card divide-y rounded-lg border shadow-sm">
              {transactions.data.results.map((txn) => (
                <li key={txn.id} className="flex flex-wrap items-center gap-3 p-3">
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="font-medium">{t(`transactionCategories.${txn.category}`)}</p>
                    <p className="text-muted-foreground text-xs">
                      {formatCalendarDate(txn.date, i18n.language)}
                      {txn.origin
                        ? ` · ${txn.origin.label}`
                        : txn.planting_cycle
                          ? ` · ${txn.planting_cycle.label}`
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
                      to={originPath(farm.id, txn)}
                      className="text-muted-foreground hover:text-foreground text-xs underline underline-offset-4 hover:decoration-2"
                      title={t('finance.linked.locked')}
                    >
                      {t(`finance.sources.${txn.source}`)}
                    </Link>
                  ) : (
                    <div className="flex gap-1">
                      <Link
                        to={`/farms/${farm.id}/finance/${txn.id}/edit`}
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
                        disabled={voidTxn.isPending}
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
              ))}
            </ul>
            <Pager
              page={page}
              count={transactions.data.count}
              pageSize={PAGE_SIZE}
              onPage={(p) => update({ page: String(p) })}
            />
          </>
        )}
      </div>
    </div>
  )
}

function SummaryCards({ summary }: { summary: FinancialSummary }) {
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
      <dl className="grid gap-4 sm:grid-cols-3">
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
    <div className="bg-card rounded-lg border p-4 shadow-sm">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd
        className={cn(
          'mt-1 text-2xl font-semibold tabular-nums',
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
                        kind === 'income' ? 'bg-success' : 'bg-secondary-foreground/60',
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
