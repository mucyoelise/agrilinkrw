import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button-variants'
import { Input, Select } from '@/components/ui/input'
import { LoadingState } from '@/components/ui/spinner'
import { EmptyState, LoadError, Pager, SectionHeader } from '@/components/ui/states'
import { useFarmContext } from '@/features/farms/farmContext'
import { formatCalendarDate } from '@/lib/format'
import { cn } from '@/lib/utils'

import { UpcomingCare } from './UpcomingCare'

import {
  ANIMAL_STATUSES,
  animalTitle,
  useAnimals,
  useBatches,
  useLivestockSummary,
  type AnimalStatus,
} from './api'

const TABS = ['animals', 'batches'] as const
type Tab = (typeof TABS)[number]

export function LivestockPage() {
  const { t } = useTranslation()
  const { farm, canEdit } = useFarmContext()
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'batches' ? 'batches' : 'animals'
  const summary = useLivestockSummary(farm.id)
  const base = `/farms/${farm.id}/livestock`

  function setTab(next: Tab) {
    setParams(next === 'animals' ? {} : { tab: next }, { replace: true })
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title={t('livestock.title')}
        description={t('livestock.description')}
        actions={
          canEdit && (
            <>
              <Link to={`${base}/animals/new`} className={buttonVariants()}>
                {t('livestock.animals.add')}
              </Link>
              <Link to={`${base}/batches/new`} className={buttonVariants({ variant: 'outline' })}>
                {t('livestock.batches.add')}
              </Link>
            </>
          )
        }
      />

      {summary.isError && <LoadError onRetry={() => void summary.refetch()} />}
      {summary.data && summary.data.head_count > 0 && (
        <section aria-labelledby="head-count" className="bg-card rounded-lg border p-4 shadow-sm">
          <h3 id="head-count" className="text-muted-foreground text-sm">
            {t('livestock.summary.title')}
          </h3>
          <p className="text-2xl font-semibold tabular-nums">
            {t('livestock.summary.head', { count: summary.data.head_count })}
          </p>
          <ul className="mt-2 flex flex-wrap gap-2 text-sm">
            {summary.data.by_species.map((row) => (
              <li key={row.species.id} className="bg-muted rounded-md px-2 py-1">
                <span className="font-medium">{row.species.name}:</span> {row.total}
                {row.animals > 0 && row.in_batches > 0 && (
                  <span className="text-muted-foreground">
                    {' '}
                    (
                    {t('livestock.summary.split', {
                      animals: row.animals,
                      batches: row.in_batches,
                    })}
                    )
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <UpcomingCare />

      <div
        role="tablist"
        aria-label={t('livestock.title')}
        className="bg-muted flex w-fit rounded-md p-1"
      >
        {TABS.map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={cn(
              'min-h-9 rounded px-3 text-sm font-medium',
              tab === value ? 'bg-card shadow-sm' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {t(`livestock.tabs.${value}`)}
          </button>
        ))}
      </div>

      {tab === 'animals' ? <AnimalsTab /> : <BatchesTab />}
    </div>
  )
}

function AnimalsTab() {
  const { t } = useTranslation()
  const { farm, canEdit } = useFarmContext()
  const [params, setParams] = useSearchParams()
  const status = (ANIMAL_STATUSES.find((s) => s === params.get('status')) ??
    (params.get('status') === 'all' ? 'all' : 'active')) as AnimalStatus | 'all'
  const q = params.get('q') ?? ''
  const page = Math.max(1, Number(params.get('page')) || 1)
  const animals = useAnimals(farm.id, { status, q: q || undefined, page })
  const base = `/farms/${farm.id}/livestock/animals`

  function update(key: string, value: string | null) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    if (key !== 'page') next.delete('page')
    setParams(next, { replace: true })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t('livestock.animals.show')}</span>
          <Select
            className="h-9 w-44"
            value={status}
            onChange={(e) => update('status', e.target.value === 'active' ? null : e.target.value)}
          >
            {[...ANIMAL_STATUSES, 'all' as const].map((s) => (
              <option key={s} value={s}>
                {t(`animalStatuses.${s}`)}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t('livestock.animals.search')}</span>
          <Input
            type="search"
            className="h-9 w-48"
            defaultValue={q}
            onChange={(e) => update('q', e.target.value.trim() || null)}
          />
        </label>
      </div>
      {animals.isPending && <LoadingState label={t('common.loading')} />}
      {animals.isError && <LoadError onRetry={() => void animals.refetch()} />}
      {animals.data?.count === 0 && (
        <EmptyState
          title={t('livestock.animals.empty.title')}
          body={
            canEdit ? t('livestock.animals.empty.body') : t('livestock.animals.empty.bodyWorker')
          }
          action={
            canEdit && (
              <Link to={`${base}/new`} className={buttonVariants()}>
                {t('livestock.animals.add')}
              </Link>
            )
          }
        />
      )}
      {animals.data && animals.data.count > 0 && (
        <>
          <ul className="bg-card divide-y rounded-lg border shadow-sm">
            {animals.data.results.map((animal) => (
              <li key={animal.id}>
                <Link
                  to={`${base}/${animal.id}`}
                  className="hover:bg-accent/40 flex flex-wrap items-center gap-3 p-3"
                >
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="font-medium break-words">{animalTitle(animal)}</p>
                    <p className="text-muted-foreground text-xs">
                      {[t(`sexes.${animal.sex}`), animal.breed].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <Badge variant={animal.status === 'active' ? 'success' : 'outline'}>
                    {t(`animalStatuses.${animal.status}`)}
                  </Badge>
                </Link>
              </li>
            ))}
          </ul>
          <Pager
            page={page}
            count={animals.data.count}
            pageSize={20}
            onPage={(p) => update('page', String(p))}
          />
        </>
      )}
    </div>
  )
}

function BatchesTab() {
  const { t, i18n } = useTranslation()
  const { farm, canEdit } = useFarmContext()
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number(params.get('page')) || 1)
  const batches = useBatches(farm.id, { page })
  const base = `/farms/${farm.id}/livestock/batches`

  return (
    <div className="space-y-4">
      {batches.isPending && <LoadingState label={t('common.loading')} />}
      {batches.isError && <LoadError onRetry={() => void batches.refetch()} />}
      {batches.data?.count === 0 && (
        <EmptyState
          title={t('livestock.batches.empty.title')}
          body={
            canEdit ? t('livestock.batches.empty.body') : t('livestock.batches.empty.bodyWorker')
          }
          action={
            canEdit && (
              <Link to={`${base}/new`} className={buttonVariants()}>
                {t('livestock.batches.add')}
              </Link>
            )
          }
        />
      )}
      {batches.data && batches.data.count > 0 && (
        <>
          <ul className="grid gap-4 sm:grid-cols-2">
            {batches.data.results.map((batch) => (
              <li key={batch.id}>
                <Link
                  to={`${base}/${batch.id}`}
                  className="bg-card hover:border-primary flex h-full flex-col gap-1 rounded-lg border p-4 shadow-sm transition-colors"
                >
                  <h3 className="font-semibold break-words">{batch.name}</h3>
                  <p className="text-muted-foreground text-sm">
                    {[batch.species.name, batch.purpose].filter(Boolean).join(' · ')}
                  </p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums">
                    {t('livestock.batches.count', { count: batch.current_count })}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {t('livestock.batches.since', {
                      date: formatCalendarDate(batch.started_on, i18n.language),
                    })}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
          <Pager
            page={page}
            count={batches.data.count}
            pageSize={20}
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
