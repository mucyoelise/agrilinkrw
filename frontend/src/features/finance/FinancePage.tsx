import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { buttonVariants } from '@/components/ui/button-variants'
import { LoadingState } from '@/components/ui/loading'
import { EmptyState, LoadError, Pager, SectionHeader } from '@/components/ui/states'
import { useFarmContext } from '@/features/farms/farmContext'
import { toFormErrors } from '@/lib/errors'
import { formatRWF, kigaliToday } from '@/lib/format'

import {
  useFinancialSummary,
  useTransactions,
  useVoidTransaction,
  type Transaction,
  type TransactionKind,
} from './api'
import { KindTabs, PeriodSelect, SummaryCards, TransactionRow } from './parts'
import { KINDS, PERIODS, periodRange, type Period } from './periods'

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

      <PeriodSelect value={period} onChange={(value) => update({ period: value })} />

      {summary.isPending && <LoadingState shape="stats" label={t('common.loading')} />}
      {summary.isError && <LoadError onRetry={() => void summary.refetch()} />}
      {summary.data && <SummaryCards summary={summary.data} />}

      <div className="space-y-3">
        <KindTabs value={kindParam} onChange={(value) => update({ kind: value })} />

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
                <TransactionRow
                  key={txn.id}
                  farmId={farm.id}
                  txn={txn}
                  onVoid={onVoid}
                  pending={voidTxn.isPending}
                />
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
