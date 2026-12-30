import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { BackLink } from '@/components/ui/back-link'
import { Alert } from '@/components/ui/alert'
import { filterControlClass, filterLabelClass } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { LoadingState } from '@/components/ui/loading'
import { EmptyState, LoadError, SectionHeader } from '@/components/ui/states'
import { useFarmContext } from '@/features/farms/farmContext'
import { serverName } from '@/i18n/serverNames'
import { formatRWF } from '@/lib/format'
import { cn } from '@/lib/utils'

import { cycleTitle, useCropSummary } from './api'
import { CycleStatusBadge, QuantityTotals, RecordedMoney } from './parts'

/** Recorded cost, income and profit per season (owners/managers). */
export function CropSummaryPage() {
  const { t } = useTranslation()
  const { canSeeFinance } = useFarmContext()
  if (!canSeeFinance) return <Alert variant="error">{t('finance.forbidden')}</Alert>
  return <Summary />
}

function Summary() {
  const { t, i18n } = useTranslation()
  const { farm } = useFarmContext()
  const [params, setParams] = useSearchParams()
  const season = params.get('season') ?? ''
  const summary = useCropSummary(farm.id, season)
  const lang = i18n.language
  const data = summary.data

  return (
    <div className="space-y-5">
      <BackLink to={`/farms/${farm.id}/crops`}>{t('crops.title')}</BackLink>
      <SectionHeader title={t('crops.summary.title')} description={t('crops.summary.explain')} />
      <label className={filterLabelClass}>
        <span className="text-muted-foreground">{t('crops.fields.season')}</span>
        <Select
          className={cn(filterControlClass, 'sm:w-48')}
          value={season}
          onChange={(e) =>
            setParams(e.target.value ? { season: e.target.value } : {}, { replace: true })
          }
        >
          <option value="">{t('crops.summary.allSeasons')}</option>
          {(data?.seasons ?? []).map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
      </label>

      {summary.isPending && <LoadingState shape="stats" label={t('common.loading')} />}
      {summary.isError && <LoadError onRetry={() => void summary.refetch()} />}
      {data && data.totals.cycle_count === 0 && <EmptyState title={t('crops.summary.empty')} />}
      {data && data.totals.cycle_count > 0 && (
        <>
          <RecordedMoney finance={data.totals} />
          {data.harvest_by_crop.length > 0 && (
            <section aria-labelledby="harvest-by-crop" className="space-y-2">
              <h3 id="harvest-by-crop" className="font-bold">
                {t('crops.summary.harvested')}
              </h3>
              <ul className="flex flex-wrap gap-2 text-sm">
                {data.harvest_by_crop.map((row) => (
                  <li
                    key={`${row.crop}-${row.unit}`}
                    className="bg-card rounded-md border px-3 py-2"
                  >
                    <span className="font-medium">{serverName(row.crop)}:</span>{' '}
                    <QuantityTotals totals={[{ unit: row.unit, quantity: row.quantity }]} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="bg-card overflow-x-auto rounded-lg border shadow-sm">
            <table className="w-full min-w-[40rem] text-sm">
              <caption className="sr-only">{t('crops.summary.tableCaption')}</caption>
              <thead className="bg-muted/50 text-muted-foreground border-b text-left text-xs tracking-wider uppercase">
                <tr>
                  <th scope="col" className="p-3 font-medium">
                    {t('crops.fields.crop')}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t('crops.fields.status')}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t('crops.fields.harvested')}
                  </th>
                  <th scope="col" className="p-3 text-right font-medium">
                    {t('crops.money.cost')}
                  </th>
                  <th scope="col" className="p-3 text-right font-medium">
                    {t('crops.money.income')}
                  </th>
                  <th scope="col" className="p-3 text-right font-medium">
                    {t('crops.money.profit')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.cycles.map((cycle) => (
                  <tr key={cycle.id}>
                    <td className="p-3">
                      <Link
                        to={`/farms/${farm.id}/crops/${cycle.id}`}
                        className="text-primary font-medium underline underline-offset-4 hover:decoration-2"
                      >
                        {cycleTitle(cycle)}
                      </Link>
                      <span className="text-muted-foreground block text-xs">
                        {[cycle.plot.name, cycle.season_label].filter(Boolean).join(' · ')}
                      </span>
                    </td>
                    <td className="p-3">
                      <CycleStatusBadge status={cycle.status} />
                    </td>
                    <td className="p-3">
                      <QuantityTotals totals={cycle.harvest_totals} />
                    </td>
                    <td className="p-3 text-right tabular-nums">
                      {formatRWF(cycle.finance!.recorded_cost, lang)}
                    </td>
                    <td className="p-3 text-right tabular-nums">
                      {formatRWF(cycle.finance!.recorded_income, lang)}
                    </td>
                    <td
                      className={cn(
                        'p-3 text-right font-medium tabular-nums',
                        Number(cycle.finance!.profit) < 0 && 'text-destructive',
                      )}
                    >
                      {formatRWF(cycle.finance!.profit, lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
