import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { buttonVariants } from '@/components/ui/button-variants'
import { filterControlClass, filterLabelClass } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { LoadingState } from '@/components/ui/loading'
import { EmptyState, LoadError, Pager, SectionHeader } from '@/components/ui/states'
import { useFarmContext } from '@/features/farms/farmContext'
import { usePlots } from '@/features/plots/api'
import { toFormErrors } from '@/lib/errors'
import { kigaliToday } from '@/lib/format'
import { cn } from '@/lib/utils'

import { useActivities, type ActivityFilters } from './api'
import { ActivityItem } from './ActivityItem'

const VIEWS = ['todo', 'done', 'all'] as const
type View = (typeof VIEWS)[number]
const PAGE_SIZE = 20

const VIEW_FILTERS: Record<View, ActivityFilters> = {
  todo: { status: 'planned', ordering: 'date' },
  done: { status: 'done', ordering: '-date' },
  all: { ordering: '-date' },
}

export function ActivitiesPage() {
  const { t } = useTranslation()
  const { farm } = useFarmContext()
  const [params, setParams] = useSearchParams()
  const view: View = VIEWS.find((v) => v === params.get('view')) ?? 'todo'
  const plotParam = Number(params.get('plot'))
  const plot = Number.isInteger(plotParam) && plotParam > 0 ? plotParam : undefined
  const page = Math.max(1, Number(params.get('page')) || 1)
  const activities = useActivities(farm.id, { ...VIEW_FILTERS[view], plot, page })
  const plots = usePlots(farm.id)
  const [actionError, setActionError] = useState<unknown>(null)
  const today = kigaliToday()

  function update(next: Record<string, string | null>) {
    const merged = new URLSearchParams(params)
    for (const [key, value] of Object.entries(next)) {
      if (value === null) merged.delete(key)
      else merged.set(key, value)
    }
    if (!('page' in next)) merged.delete('page')
    setParams(merged, { replace: true })
  }

  const newBase = `/farms/${farm.id}/activities/new`
  const plotQuery = plot ? `&plot=${plot}` : ''

  return (
    <div className="space-y-5">
      <SectionHeader
        title={t('activities.title')}
        description={t('activities.description')}
        actions={
          <>
            <Link to={`${newBase}?status=done${plotQuery}`} className={buttonVariants()}>
              {t('activities.recordDone')}
            </Link>
            <Link
              to={`${newBase}?status=planned${plotQuery}`}
              className={buttonVariants({ variant: 'outline' })}
            >
              {t('activities.plan')}
            </Link>
          </>
        }
      />

      <div className="flex flex-wrap items-end gap-3">
        <div
          role="tablist"
          aria-label={t('activities.viewLabel')}
          className="bg-muted flex rounded-md p-1"
        >
          {VIEWS.map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => update({ view: v === 'todo' ? null : v })}
              className={cn(
                'min-h-9 rounded px-3 text-sm font-medium',
                view === v ? 'bg-card shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t(`activities.views.${v}`)}
            </button>
          ))}
        </div>
        {plots.data && plots.data.count > 0 && (
          <label className={filterLabelClass}>
            <span className="text-muted-foreground">{t('activities.filterPlot')}</span>
            <Select
              className={cn(filterControlClass, 'sm:w-44')}
              value={plot ?? ''}
              onChange={(e) => update({ plot: e.target.value || null })}
            >
              <option value="">{t('activities.allPlots')}</option>
              {plots.data.results.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </label>
        )}
      </div>

      {actionError !== null && <Alert variant="error">{toFormErrors(actionError, t).form}</Alert>}
      {activities.isPending && <LoadingState label={t('common.loading')} />}
      {activities.isError && <LoadError onRetry={() => void activities.refetch()} />}

      {activities.data?.count === 0 && (
        <EmptyState
          title={t(`activities.empty.${view}.title`)}
          body={t(`activities.empty.${view}.body`)}
        />
      )}

      {activities.data && activities.data.count > 0 && (
        <>
          <ul className="bg-card divide-y rounded-lg border shadow-sm">
            {activities.data.results.map((activity) => (
              <li key={activity.id}>
                <ActivityItem
                  activity={activity}
                  farmId={farm.id}
                  role={farm.my_role}
                  today={today}
                  onError={setActionError}
                />
              </li>
            ))}
          </ul>
          <Pager
            page={page}
            count={activities.data.count}
            pageSize={PAGE_SIZE}
            onPage={(p) => update({ page: String(p) })}
          />
        </>
      )}
    </div>
  )
}
