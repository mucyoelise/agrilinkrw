import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import {
  AlertIcon,
  CheckIcon,
  FinanceIcon,
  InquiryIcon,
  OrderIcon,
  TransportIcon,
} from '@/components/ui/icons'
import { LoadingState } from '@/components/ui/loading'
import { EmptyState, LoadError } from '@/components/ui/states'
import { StatCard } from '@/features/dashboard/StatCard'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'
import { formatRWF } from '@/lib/format'

import { useSetAccepting, useTransportDashboard, type TransportDashboard } from './api'
import { NoTrackingNote } from './DirectoryPages'
import { RequestList } from './parts'

/** Home page of a transport company: new requests, jobs under way and recent results. */
export function TransportDashboardPage() {
  const { t } = useTranslation()
  const dashboard = useTransportDashboard()

  if (dashboard.isPending) return <LoadingState shape="stats" label={t('common.loading')} />
  if (dashboard.isError && !isApiError(dashboard.error, 404)) {
    return <LoadError onRetry={() => void dashboard.refetch()} />
  }
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">
          {dashboard.data?.provider.business_name ?? t('transport.company.title')}
        </h1>
        {dashboard.data && (
          <p className="text-muted-foreground text-sm">{t('transport.company.title')}</p>
        )}
      </div>
      {dashboard.data ? (
        <Overview data={dashboard.data} />
      ) : (
        <EmptyState
          title={t('transport.company.setupTitle')}
          body={t('transport.company.setupBody')}
          action={
            <Link to="/transport/provider" className={buttonVariants()}>
              {t('transport.company.setupAction')}
            </Link>
          }
        />
      )}
      <NoTrackingNote />
    </div>
  )
}

function Overview({ data }: { data: TransportDashboard }) {
  const { t, i18n } = useTranslation()
  const { provider, counts } = data
  const setAccepting = useSetAccepting()
  const error = toFormErrors(setAccepting.error, t).form
  const stat = (key: 'requested' | 'quoted' | 'scheduled' | 'picked_up') => ({
    label: t(`transport.company.stats.${key}`),
    value: String(counts[key]),
    detail: t(`transport.company.stats.${key}Detail`),
  })

  return (
    <>
      {provider.suspended ? (
        <Alert variant="error">{t('transport.profile.suspended')}</Alert>
      ) : (
        <Alert
          variant={provider.accepting_requests ? 'success' : 'warning'}
          className="flex flex-wrap items-center justify-between gap-3"
        >
          {t(`transport.company.${provider.accepting_requests ? 'accepting' : 'notAccepting'}`)}
          <Button
            size="sm"
            variant="outline"
            disabled={setAccepting.isPending}
            onClick={() => setAccepting.mutate(!provider.accepting_requests)}
          >
            {t(`transport.company.${provider.accepting_requests ? 'pause' : 'resume'}`)}
          </Button>
        </Alert>
      )}
      {error && <Alert variant="error">{error}</Alert>}

      <dl className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-4">
        <StatCard
          {...stat('requested')}
          icon={InquiryIcon}
          tone={counts.requested > 0 ? 'warning' : undefined}
        />
        <StatCard {...stat('quoted')} icon={AlertIcon} />
        <StatCard {...stat('scheduled')} icon={OrderIcon} />
        <StatCard {...stat('picked_up')} icon={TransportIcon} />
        <StatCard
          label={t('transport.company.stats.delivered')}
          icon={CheckIcon}
          value={String(data.delivered_last_30_days)}
          detail={t('transport.company.stats.deliveredDetail', { count: counts.delivered })}
        />
        <StatCard
          label={t('transport.company.stats.value')}
          icon={FinanceIcon}
          value={formatRWF(data.value_last_30_days_rwf, i18n.language)}
          detail={t('transport.company.stats.valueDetail')}
        />
      </dl>

      <section aria-labelledby="to-do-title" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="to-do-title" className="text-lg font-bold">
            {t('transport.company.toDo')}
          </h2>
          <Link
            to="/transport/requests?role=provider"
            className="text-primary text-sm font-medium underline underline-offset-4 hover:decoration-2"
          >
            {t('transport.company.allJobs')}
          </Link>
        </div>
        {data.to_do.length > 0 ? (
          <RequestList requests={data.to_do} />
        ) : (
          <p className="bg-card text-muted-foreground rounded-lg border border-dashed p-6 text-center text-sm">
            {t('transport.company.toDoEmpty')}
          </p>
        )}
      </section>
    </>
  )
}
