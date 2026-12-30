import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { buttonVariants } from '@/components/ui/button-variants'
import { filterControlClass, filterLabelClass } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { LoadingState } from '@/components/ui/loading'
import { EmptyState, LoadError, Pager } from '@/components/ui/states'
import { useFarms } from '@/features/farms/api'
import { toFormErrors } from '@/lib/errors'
import { formatRWF, kigaliToday } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  useMyFinancialSummary,
  useMyTransactions,
  useVoidMyTransaction,
  type MyTransaction,
  type TransactionKind,
} from './api'
import { KindTabs, PeriodSelect, SummaryCards, TransactionRow } from './parts'
import { PERIODS, periodRange } from './periods'

/** Farm finance: income and expenses of every farm the user owns or manages. */
export function MyFinancePage() {
  const { t } = useTranslation()
  const farms = useFarms()
  const [params] = useSearchParams()
  const mine = (farms.data?.results ?? []).filter((farm) => farm.my_role !== 'worker')
  const asked = params.get('farm')
  const farm = mine.find((f) => String(f.id) === asked)

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{t('finance.all.title')}</h1>
        <p className="text-muted-foreground mt-1 text-sm">{t('finance.all.description')}</p>
      </div>
      {farms.isPending && <LoadingState shape="stats" label={t('common.loading')} />}
      {farms.isError && <LoadError onRetry={() => void farms.refetch()} />}
      {farms.data && mine.length === 0 && (
        <EmptyState title={t('finance.all.emptyTitle')} body={t('finance.all.emptyBody')} />
      )}
      {mine.length > 0 &&
        (asked && !farm ? (
          <Alert variant="error">
            {t('finance.all.farmUnavailable')}{' '}
            <Link to="/finance" className="underline underline-offset-4 hover:decoration-2">
              {t('finance.all.showAll')}
            </Link>
          </Alert>
        ) : (
          <Overview farms={mine} farmId={farm?.id} />
        ))}
    </div>
  )
}

function Overview({ farms, farmId }: { farms: { id: number; name: string }[]; farmId?: number }) {
  const { t, i18n } = useTranslation()
  const [params, setParams] = useSearchParams()
  const period = PERIODS.find((p) => p === params.get('period')) ?? 'last30'
  const kind = (['income', 'expense'] as const).find((k) => k === params.get('kind'))
  const page = Math.max(1, Number(params.get('page')) || 1)
  const range = periodRange(period, kigaliToday())
  const summary = useMyFinancialSummary({ ...range, farm: farmId })
  const transactions = useMyTransactions({
    ...range,
    farm: farmId,
    kind: kind as TransactionKind | undefined,
    page,
  })
  const voidTxn = useVoidMyTransaction()
  const target = farmId ?? (farms.length === 1 ? farms[0].id : undefined)

  function update(next: Record<string, string | null>) {
    const merged = new URLSearchParams(params)
    for (const [key, value] of Object.entries(next)) {
      if (value) merged.set(key, value)
      else merged.delete(key)
    }
    if (!('page' in next)) merged.delete('page')
    setParams(merged, { replace: true })
  }

  function onVoid(txn: MyTransaction) {
    const amount = formatRWF(txn.amount_rwf, i18n.language)
    if (window.confirm(t('finance.voidConfirm', { amount }))) voidTxn.mutate(txn)
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <label className={filterLabelClass}>
          <span className="text-muted-foreground">{t('finance.all.farm')}</span>
          <Select
            className={cn(filterControlClass, 'sm:w-48')}
            value={farmId ?? ''}
            onChange={(e) => update({ farm: e.target.value || null })}
          >
            <option value="">{t('farms.switcher.all')}</option>
            {farms.map((farm) => (
              <option key={farm.id} value={farm.id}>
                {farm.name}
              </option>
            ))}
          </Select>
        </label>
        <PeriodSelect value={period} onChange={(value) => update({ period: value })} />
      </div>

      {target ? (
        <div className="flex flex-wrap gap-2">
          <Link to={`/farms/${target}/finance/new?kind=expense`} className={buttonVariants()}>
            {t('finance.recordExpense')}
          </Link>
          <Link
            to={`/farms/${target}/finance/new?kind=income`}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('finance.recordIncome')}
          </Link>
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">{t('finance.all.chooseFarm')}</p>
      )}

      {summary.isPending && <LoadingState shape="lines" label={t('common.loading')} />}
      {summary.isError && <LoadError onRetry={() => void summary.refetch()} />}
      {summary.data && <SummaryCards summary={summary.data} />}

      <div className="space-y-3">
        <KindTabs value={kind ?? 'all'} onChange={(value) => update({ kind: value })} />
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
                  farmId={txn.farm.id}
                  farmName={farmId ? undefined : txn.farm.name}
                  txn={txn}
                  pending={voidTxn.isPending}
                  onVoid={() => onVoid(txn)}
                />
              ))}
            </ul>
            <Pager
              page={page}
              count={transactions.data.count}
              pageSize={20}
              onPage={(p) => update({ page: String(p) })}
            />
          </>
        )}
      </div>
    </>
  )
}
