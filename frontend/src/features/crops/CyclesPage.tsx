import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { buttonVariants } from '@/components/ui/button-variants'
import { LoadingState } from '@/components/ui/spinner'
import { EmptyState, LoadError, Pager, SectionHeader } from '@/components/ui/states'
import { useFarmContext } from '@/features/farms/farmContext'
import { formatCalendarDate } from '@/lib/format'
import { cn } from '@/lib/utils'

import { CYCLE_STATUSES, cycleTitle, useCycles, type CycleStatus } from './api'
import { CycleStatusBadge, QuantityTotals, RecordedMoney } from './parts'

const VIEWS = ['all', ...CYCLE_STATUSES] as const
type View = (typeof VIEWS)[number]
const PAGE_SIZE = 20

export function CyclesPage() {
  const { t, i18n } = useTranslation()
  const { farm, canEdit } = useFarmContext()
  const [params, setParams] = useSearchParams()
  const view: View = VIEWS.find((v) => v === params.get('status')) ?? 'all'
  const page = Math.max(1, Number(params.get('page')) || 1)
  const status: CycleStatus | undefined = view === 'all' ? undefined : view
  const cycles = useCycles(farm.id, { status, page })
  const base = `/farms/${farm.id}/crops`

  function setView(next: View) {
    setParams(next === 'all' ? {} : { status: next }, { replace: true })
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title={t('crops.title')}
        description={t('crops.description')}
        actions={
          canEdit && (
            <>
              <Link to={`${base}/new`} className={buttonVariants()}>
                {t('crops.start')}
              </Link>
              <Link to={`${base}/summary`} className={buttonVariants({ variant: 'outline' })}>
                {t('crops.summary.title')}
              </Link>
              <Link to={`${base}/types`} className={buttonVariants({ variant: 'ghost' })}>
                {t('crops.types.title')}
              </Link>
            </>
          )
        }
      />

      <div
        role="tablist"
        aria-label={t('crops.statusLabel')}
        className="bg-muted flex w-fit max-w-full overflow-x-auto rounded-md p-1"
      >
        {VIEWS.map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={view === v}
            onClick={() => setView(v)}
            className={cn(
              'min-h-9 shrink-0 rounded px-3 text-sm font-medium',
              view === v ? 'bg-card shadow-sm' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {v === 'all' ? t('crops.allStatuses') : t(`cycleStatuses.${v}`)}
          </button>
        ))}
      </div>

      {cycles.isPending && <LoadingState label={t('common.loading')} />}
      {cycles.isError && <LoadError onRetry={() => void cycles.refetch()} />}
      {cycles.data?.count === 0 && (
        <EmptyState
          title={t('crops.empty.title')}
          body={canEdit ? t('crops.empty.body') : t('crops.empty.bodyWorker')}
          action={
            canEdit &&
            view === 'all' && (
              <Link to={`${base}/new`} className={buttonVariants()}>
                {t('crops.start')}
              </Link>
            )
          }
        />
      )}

      {cycles.data && cycles.data.count > 0 && (
        <>
          <ul className="grid gap-4 md:grid-cols-2">
            {cycles.data.results.map((cycle) => (
              <li key={cycle.id}>
                <Link
                  to={`${base}/${cycle.id}`}
                  className="bg-card hover:border-primary flex h-full flex-col gap-3 rounded-lg border p-4 shadow-sm transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-semibold break-words">{cycleTitle(cycle)}</h3>
                      <p className="text-muted-foreground text-sm">
                        {[cycle.plot.name, cycle.season_label].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <CycleStatusBadge status={cycle.status} />
                  </div>
                  <dl className="grid grid-cols-2 gap-2 text-sm">
                    <div>
                      <dt className="text-muted-foreground text-xs">{t('crops.fields.planted')}</dt>
                      <dd>{formatCalendarDate(cycle.planting_date, i18n.language)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground text-xs">
                        {t('crops.fields.harvested')}
                      </dt>
                      <dd>
                        <QuantityTotals totals={cycle.harvest_totals} />
                      </dd>
                    </div>
                  </dl>
                  {cycle.finance && <RecordedMoney finance={cycle.finance} compact />}
                </Link>
              </li>
            ))}
          </ul>
          <Pager
            page={page}
            count={cycles.data.count}
            pageSize={PAGE_SIZE}
            onPage={(p) => {
              const next = new URLSearchParams(params)
              next.set('page', String(p))
              setParams(next, { replace: true })
            }}
          />
        </>
      )}
    </div>
  )
}
