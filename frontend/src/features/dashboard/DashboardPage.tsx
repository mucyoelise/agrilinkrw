import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  ActivityIcon,
  AlertIcon,
  CheckIcon,
  FinanceIcon,
  LivestockIcon,
  PlotIcon,
  PlusIcon,
} from '@/components/ui/icons'
import { LoadingState } from '@/components/ui/loading'
import { LoadError } from '@/components/ui/states'
import { useCurrentUser } from '@/features/auth/api'
import { ActivityItem } from '@/features/activities/ActivityItem'
import type { Activity } from '@/features/activities/api'
import type { FarmType } from '@/features/farms/api'
import { useFarmContext } from '@/features/farms/farmContext'
import type { FarmSection } from '@/features/farms/section'
import type { Reminder } from '@/features/livestock/care'
import { ReminderList } from '@/features/livestock/UpcomingCare'
import { serverName } from '@/i18n/serverNames'
import { toFormErrors } from '@/lib/errors'
import { addDays, formatCalendarDate, formatRWF, intlLocale } from '@/lib/format'
import { cn } from '@/lib/utils'

import { useDashboard, type Dashboard } from './api'
import { StatCard } from './StatCard'

/** Farm overview. Every figure comes from the dashboard API (derived from saved records). */
export function DashboardPage() {
  const { t } = useTranslation()
  const { farm } = useFarmContext()
  const dashboard = useDashboard(farm.id)

  if (dashboard.isPending) return <LoadingState shape="stats" label={t('common.loading')} />
  if (dashboard.isError) return <LoadError onRetry={() => void dashboard.refetch()} />
  return <DashboardView data={dashboard.data} />
}

/** What a mixed farm's dashboard shows when opened from one section; other farms show it all. */
function sides(farmType: FarmType, view: FarmSection | null) {
  return {
    fields: view !== 'livestock',
    crops: farmType !== 'livestock' && view !== 'livestock',
    livestock: farmType !== 'crop' && view !== 'crop',
  }
}

function DashboardView({ data: all }: { data: Dashboard }) {
  const { t, i18n } = useTranslation()
  const { farm, canEdit, view } = useFarmContext()
  const { data: me } = useCurrentUser()
  const [actionError, setActionError] = useState<unknown>(null)
  const lang = i18n.language
  const base = `/farms/${farm.id}`
  const show = sides(farm.farm_type, view)
  const growsCrops = show.crops
  const keepsLivestock = show.livestock
  const data: Dashboard = {
    ...all,
    agenda: show.fields ? all.agenda : [],
    overdue: show.fields ? all.overdue : [],
    care: show.livestock ? all.care : { ...all.care, reminders: [] },
  }
  const overdueCare = data.care.reminders.filter((r) => r.overdue)

  return (
    <div className="space-y-6">
      <div>
        <p className="text-primary text-xs font-extrabold tracking-widest uppercase">
          {t('dashboard.today')}
        </p>
        <p className="text-2xl font-bold tracking-tight">
          {formatCalendarDate(data.today, lang, { dateStyle: 'full' })}
        </p>
        {me?.first_name && (
          <p className="text-muted-foreground text-sm">
            {t('dashboard.greeting', { name: me.first_name })}
          </p>
        )}
      </div>

      <GettingStarted data={data} />

      {actionError !== null && <Alert variant="error">{toFormErrors(actionError, t).form}</Alert>}

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] sm:gap-4">
        {show.fields && (
          <StatCard
            label={t('dashboard.stats.plots')}
            icon={PlotIcon}
            value={String(data.plots.count)}
            detail={[
              t('dashboard.stats.plotsArea', {
                value: new Intl.NumberFormat(intlLocale(lang), {
                  maximumFractionDigits: 2,
                }).format(Number(data.plots.total_area_hectares)),
              }),
              ...(growsCrops
                ? [t('dashboard.stats.growing', { count: data.crops.growing_cycles })]
                : []),
            ].join(' · ')}
          />
        )}
        {keepsLivestock && (
          <StatCard
            label={t('dashboard.stats.animals')}
            icon={LivestockIcon}
            value={String(data.livestock.head_count)}
            detail={[
              data.livestock.by_species
                .map((row) => `${serverName(row.species.name)} ${row.total}`)
                .join(' · ') || t('dashboard.stats.noAnimals'),
              ...data.care.production_last_7_days.map((row) =>
                t('dashboard.stats.produced', {
                  product: t(`products.${row.product}`),
                  value: t(`careUnits.${row.unit}`, {
                    count: Number(row.quantity),
                    value: new Intl.NumberFormat(intlLocale(lang), {
                      maximumFractionDigits: 3,
                    }).format(Number(row.quantity)),
                  }),
                }),
              ),
            ].join(' · ')}
          />
        )}
        {show.fields && (
          <>
            <StatCard
              label={t('dashboard.stats.dueToday')}
              icon={ActivityIcon}
              value={String(data.activities.due_today)}
              detail={t('dashboard.stats.upcoming', { count: data.activities.upcoming })}
            />
            <StatCard
              label={t('dashboard.stats.overdue')}
              icon={AlertIcon}
              value={String(data.activities.overdue)}
              detail={t('dashboard.stats.doneRecently', {
                count: data.activities.done_last_30_days,
              })}
              tone={data.activities.overdue > 0 ? 'warning' : undefined}
            />
          </>
        )}
        {data.finance ? (
          <StatCard
            label={t('dashboard.stats.net')}
            icon={FinanceIcon}
            value={formatRWF(data.finance.net, lang)}
            detail={t('dashboard.stats.incomeExpense', {
              income: formatRWF(data.finance.income, lang),
              expense: formatRWF(data.finance.expense, lang),
            })}
            tone={Number(data.finance.net) < 0 ? 'destructive' : undefined}
          />
        ) : (
          <StatCard
            label={t('dashboard.stats.totalActivities')}
            icon={ActivityIcon}
            value={String(data.activities.total)}
            detail={t('dashboard.stats.totalActivitiesHint')}
          />
        )}
      </dl>

      {(data.overdue.length > 0 || overdueCare.length > 0) && (
        <Card aria-labelledby="overdue-title" className="border-warning/60">
          <CardHeader>
            <CardTitle id="overdue-title">{t('dashboard.overdue.title')}</CardTitle>
            <CardDescription>{t('dashboard.overdue.description')}</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {data.overdue.map((activity) => (
                <li key={activity.id}>
                  <ActivityItem
                    activity={activity}
                    farmId={farm.id}
                    role={farm.my_role}
                    today={data.today}
                    compact
                    onError={setActionError}
                  />
                  <p className="text-muted-foreground -mt-1 pb-2 pl-9 text-xs">
                    {t('dashboard.overdue.was', { date: formatCalendarDate(activity.date, lang) })}
                  </p>
                </li>
              ))}
            </ul>
            {overdueCare.length > 0 && <ReminderList items={overdueCare} />}
          </CardContent>
        </Card>
      )}

      <WeekView data={data} onError={setActionError} />

      <section aria-labelledby="quick-actions" className="space-y-3">
        <h2 id="quick-actions" className="text-lg font-bold">
          {t('dashboard.quick.title')}
        </h2>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-2.5">
          {show.fields && (
            <>
              <QuickAction to={`${base}/activities/new?status=done`}>
                {t('activities.recordDone')}
              </QuickAction>
              <QuickAction to={`${base}/activities/new?status=planned`}>
                {t('activities.plan')}
              </QuickAction>
            </>
          )}
          {canEdit && show.fields && (
            <QuickAction to={`${base}/plots/new`}>{t('plots.add')}</QuickAction>
          )}
          {canEdit && growsCrops && (
            <QuickAction to={`${base}/crops/new`}>{t('crops.start')}</QuickAction>
          )}
          {canEdit && keepsLivestock && (
            <>
              <QuickAction to={`${base}/livestock/animals/new`}>
                {t('livestock.animals.add')}
              </QuickAction>
              <QuickAction to={`${base}/livestock/batches/new`}>
                {t('livestock.batches.add')}
              </QuickAction>
            </>
          )}
          {data.finance && (
            <>
              <QuickAction to={`${base}/finance/new?kind=expense`}>
                {t('finance.recordExpense')}
              </QuickAction>
              <QuickAction to={`${base}/finance/new?kind=income`}>
                {t('finance.recordIncome')}
              </QuickAction>
            </>
          )}
        </div>
      </section>
    </div>
  )
}

function QuickAction({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="bg-card hover:border-primary flex min-h-14 items-center gap-3 rounded-lg border p-3 text-sm font-medium shadow-sm transition-colors"
    >
      <span className="bg-secondary text-primary flex size-8 shrink-0 items-center justify-center rounded-md">
        <PlusIcon className="size-4" />
      </span>
      {children}
    </Link>
  )
}

function WeekView({ data, onError }: { data: Dashboard; onError: (error: unknown) => void }) {
  const { t, i18n } = useTranslation()
  const { farm, view } = useFarmContext()
  const show = sides(farm.farm_type, view)
  const lang = i18n.language
  const days = Array.from({ length: 7 }, (_, i) => addDays(data.agenda_start, i))
  const byDay = new Map<string, Activity[]>(days.map((day) => [day, []]))
  for (const activity of data.agenda) byDay.get(activity.date)?.push(activity)
  const careByDay = new Map<string, Reminder[]>(days.map((day) => [day, []]))
  for (const item of data.care.reminders) {
    if (!item.overdue) careByDay.get(item.due_date)?.push(item)
  }
  const nothingPlanned = data.agenda.length === 0 && [...careByDay.values()].every((l) => !l.length)

  return (
    <section aria-labelledby="week-title" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 id="week-title" className="text-lg font-bold">
          {t('dashboard.week.title')}
        </h2>
        {show.fields && (
          <span className="flex flex-wrap gap-4 text-sm font-medium">
            {/* A livestock farm's menu has only animal sections; its plots stay reachable here. */}
            {farm.farm_type === 'livestock' && (
              <Link
                to={`/farms/${farm.id}/plots`}
                className="text-primary underline underline-offset-4 hover:decoration-2"
              >
                {t('farmNav.plots')}
              </Link>
            )}
            <Link
              to={`/farms/${farm.id}/activities`}
              className="text-primary underline underline-offset-4 hover:decoration-2"
            >
              {t('dashboard.week.all')}
            </Link>
          </span>
        )}
      </div>
      {nothingPlanned && (
        <p className="bg-card text-muted-foreground rounded-lg border border-dashed p-4 text-sm">
          {t('dashboard.week.empty')}
        </p>
      )}
      <ol className="grid gap-2 xl:grid-cols-7">
        {days.map((day) => {
          const items = byDay.get(day) ?? []
          const care = careByDay.get(day) ?? []
          const isToday = day === data.today
          return (
            <li
              key={day}
              className={cn(
                'bg-card min-w-0 rounded-lg border p-3 xl:min-h-32 xl:p-2',
                items.length === 0 && care.length === 0 && 'hidden xl:block',
                isToday && 'border-primary',
              )}
            >
              <p className="flex items-baseline gap-2 xl:flex-col xl:gap-0">
                <span
                  className={cn('text-lg font-semibold tabular-nums', isToday && 'text-primary')}
                >
                  {formatCalendarDate(day, lang, { day: 'numeric' })}
                </span>
                <span className="text-muted-foreground text-xs">
                  {isToday
                    ? t('dashboard.week.today')
                    : formatCalendarDate(day, lang, { weekday: 'long', month: 'short' })}
                </span>
              </p>
              {items.length > 0 && (
                <ul className="mt-1 divide-y">
                  {items.map((activity) => (
                    <li key={activity.id}>
                      <ActivityItem
                        activity={activity}
                        farmId={farm.id}
                        role={farm.my_role}
                        today={data.today}
                        compact
                        onError={onError}
                      />
                    </li>
                  ))}
                </ul>
              )}
              {care.length > 0 && <ReminderList items={care} compact />}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

type Step = { key: string; done: boolean; to?: string }

/** Onboarding steps derived from saved records; hidden once everything is done. */
function GettingStarted({ data }: { data: Dashboard }) {
  const { t } = useTranslation()
  const { farm, canEdit, view } = useFarmContext()
  const show = sides(farm.farm_type, view)
  const base = `/farms/${farm.id}`
  const steps: Step[] = [
    { key: 'farm', done: true },
    ...(canEdit && show.fields
      ? [{ key: 'plot', done: data.plots.count > 0, to: `${base}/plots/new` }]
      : []),
    ...(canEdit && show.livestock
      ? [
          {
            key: 'livestock',
            done: data.livestock.head_count > 0,
            to: `${base}/livestock`,
          },
        ]
      : []),
    ...(canEdit && show.crops
      ? [
          {
            key: 'cycle',
            done: data.crops.total_cycles > 0,
            to: `${base}/crops/new`,
          },
        ]
      : []),
    ...(show.fields
      ? [
          {
            key: 'activity',
            done: data.activities.total > 0,
            to: `${base}/activities/new?status=planned`,
          },
        ]
      : []),
    ...(data.finance
      ? [
          {
            key: 'finance',
            done: data.finance.all_time_transaction_count > 0,
            to: `${base}/finance/new?kind=expense`,
          },
        ]
      : []),
    ...(canEdit ? [{ key: 'team', done: farm.member_count > 1, to: `${base}/settings` }] : []),
  ]
  const completed = steps.filter((s) => s.done).length
  if (completed === steps.length) return null
  const percent = Math.round((completed / steps.length) * 100)

  return (
    <Card aria-labelledby="getting-started">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle id="getting-started">{t('dashboard.start.title')}</CardTitle>
          <CardDescription>{t('dashboard.start.description')}</CardDescription>
        </div>
        <div className="w-full text-sm sm:w-40 sm:text-right">
          <p className="font-medium">
            {t('dashboard.start.progress', { done: completed, total: steps.length })}
          </p>
          <div
            role="progressbar"
            aria-label={t('dashboard.start.title')}
            aria-valuemin={0}
            aria-valuemax={steps.length}
            aria-valuenow={completed}
            className="bg-muted mt-2 h-2 overflow-hidden rounded-full"
          >
            <div className="bg-progress h-full rounded-full" style={{ width: `${percent}%` }} />
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <ol className="divide-y">
          {steps.map((step) => {
            const content = (
              <>
                <span
                  aria-hidden="true"
                  className={cn(
                    'flex size-7 shrink-0 items-center justify-center rounded-full border-2',
                    step.done && 'bg-primary border-primary text-primary-foreground',
                  )}
                >
                  {step.done && <CheckIcon className="size-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">
                    {t(`dashboard.start.steps.${step.key}.title`)}{' '}
                    <span className="sr-only">
                      ({step.done ? t('welcome.done') : t('welcome.todo')})
                    </span>
                  </span>
                  <span className="text-muted-foreground block text-sm">
                    {t(`dashboard.start.steps.${step.key}.body`)}
                  </span>
                </span>
                {!step.done && step.to && (
                  <span aria-hidden="true" className="text-muted-foreground">
                    ›
                  </span>
                )}
              </>
            )
            return (
              <li key={step.key}>
                {!step.done && step.to ? (
                  <Link
                    to={step.to}
                    className="hover:bg-accent/40 -mx-2 flex items-center gap-3 rounded-md px-2 py-3"
                  >
                    {content}
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 py-3">{content}</div>
                )}
              </li>
            )
          })}
        </ol>
      </CardContent>
    </Card>
  )
}
