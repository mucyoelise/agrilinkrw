import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { buttonVariants } from '@/components/ui/button-variants'
import { CropIcon, FinanceIcon, InquiryIcon, LivestockIcon } from '@/components/ui/icons'
import { LoadingState } from '@/components/ui/loading'
import { LoadError } from '@/components/ui/states'
import { useCurrentUser } from '@/features/auth/api'
import { StatCard } from '@/features/dashboard/StatCard'
import { useFarms } from '@/features/farms/api'
import { FarmCards } from '@/features/farms/FarmsPage'
import { getLastFarmId } from '@/features/farms/lastFarm'
import { inSection } from '@/features/farms/section'
import { useMyFinancialSummary } from '@/features/finance/api'
import { formatCalendarDate, formatRWF, kigaliToday } from '@/lib/format'

import { useWaitingItems } from './notifications'
import { usePortal } from './portal'
import { WaitingList } from './WaitingList'

/** Home of the user portal: my farms, my money and what is waiting for me. */
export function OverviewPage() {
  const { t, i18n } = useTranslation()
  const { data: user } = useCurrentUser()
  const farms = useFarms()
  const list = farms.data?.results ?? []
  const seesFinance = list.some((farm) => farm.my_role !== 'worker')
  const finance = useMyFinancialSummary({}, seesFinance)
  const waiting = useWaitingItems(true, usePortal().portals)
  if (!user) return null

  const isFarmer = user.roles.includes('farmer')
  const crop = list.filter((farm) => inSection('crop', farm)).length
  const livestock = list.filter((farm) => inSection('livestock', farm)).length
  const lastId = getLastFarmId()
  const ordered = [...list].sort((a, b) => Number(b.id === lastId) - Number(a.id === lastId))

  return (
    <div className="space-y-6">
      <div>
        <p className="text-primary text-xs font-extrabold tracking-widest uppercase">
          {formatCalendarDate(kigaliToday(), i18n.language, { dateStyle: 'full' })}
        </p>
        <h1 className="mt-1 text-2xl font-bold">
          {t('overview.title', { name: user.first_name || user.email })}
        </h1>
      </div>

      <dl className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-4">
        {(isFarmer || crop > 0) && farms.data && (
          <StatCard
            label={t('overview.cropFarms')}
            icon={CropIcon}
            value={String(crop)}
            detail={t('overview.cropFarmsHint')}
          />
        )}
        {(isFarmer || livestock > 0) && farms.data && (
          <StatCard
            label={t('overview.livestockFarms')}
            icon={LivestockIcon}
            value={String(livestock)}
            detail={t('overview.livestockFarmsHint')}
          />
        )}
        {seesFinance && finance.data && (
          <StatCard
            label={t('dashboard.stats.net')}
            icon={FinanceIcon}
            value={formatRWF(finance.data.net, i18n.language)}
            detail={t('dashboard.stats.incomeExpense', {
              income: formatRWF(finance.data.income, i18n.language),
              expense: formatRWF(finance.data.expense, i18n.language),
            })}
            tone={Number(finance.data.net) < 0 ? 'destructive' : undefined}
          />
        )}
        <StatCard
          label={t('overview.waiting')}
          icon={InquiryIcon}
          value={waiting.isPending || waiting.isError ? '—' : String(waiting.total)}
          detail={t('overview.waitingHint')}
          tone={waiting.total > 0 ? 'warning' : undefined}
        />
      </dl>

      {waiting.items.length > 0 && (
        <section aria-labelledby="waiting-title" className="space-y-3">
          <h2 id="waiting-title" className="text-lg font-bold">
            {t('overview.waiting')}
          </h2>
          <WaitingList items={waiting.items} />
        </section>
      )}

      {farms.isPending && <LoadingState label={t('farms.loading')} />}
      {farms.isError && <LoadError onRetry={() => void farms.refetch()} />}
      {ordered.length > 0 && (
        <section aria-labelledby="farms-title" className="space-y-3">
          <h2 id="farms-title" className="text-lg font-bold">
            {t('farms.title')}
          </h2>
          <FarmCards farms={ordered} />
        </section>
      )}

      <section aria-labelledby="start-title" className="space-y-3">
        <h2 id="start-title" className="text-lg font-bold">
          {t('overview.start')}
        </h2>
        <div className="flex flex-wrap gap-2">
          {isFarmer && farms.data && list.length === 0 && (
            <>
              <Link to="/farms/new?type=crop" className={buttonVariants()}>
                {t('sections.crop.register')}
              </Link>
              <Link to="/farms/new?type=livestock" className={buttonVariants()}>
                {t('sections.livestock.register')}
              </Link>
            </>
          )}
          <Link to="/market" className={buttonVariants({ variant: 'outline' })}>
            {t('overview.browse')}
          </Link>
          <Link to="/market/selling" className={buttonVariants({ variant: 'outline' })}>
            {t('overview.sell')}
          </Link>
          <Link to="/transport" className={buttonVariants({ variant: 'outline' })}>
            {t('overview.findTransport')}
          </Link>
        </div>
      </section>
    </div>
  )
}
