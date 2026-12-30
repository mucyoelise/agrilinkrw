import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { LoadingState } from '@/components/ui/loading'
import { LoadError } from '@/components/ui/states'
import { serverName } from '@/i18n/serverNames'
import { formatKigaliDateTime, intlLocale } from '@/lib/format'

import { useMonitoringReport, type MonitoringReport } from './api'
import { DataTable } from './DataTable'

/** Printable totals of registered farms, livestock and growing crops. */
export function ReportPage() {
  const { t, i18n } = useTranslation()
  const report = useMonitoringReport()

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('system.report.title')}</h1>
          {report.data && (
            <p className="text-muted-foreground mt-1 text-sm">
              {t('system.report.generated', {
                time: formatKigaliDateTime(report.data.generated_at, i18n.language),
              })}
            </p>
          )}
        </div>
        {report.data && (
          <Button variant="outline" className="print:hidden" onClick={() => window.print()}>
            {t('system.report.print')}
          </Button>
        )}
      </div>
      {report.isPending && <LoadingState shape="stats" label={t('common.loading')} />}
      {report.isError && <LoadError onRetry={() => void report.refetch()} />}
      {report.data && <Report data={report.data} />}
    </div>
  )
}

function Report({ data }: { data: MonitoringReport }) {
  const { t, i18n } = useTranslation()
  const format = new Intl.NumberFormat(intlLocale(i18n.language))
  const num = <T,>(key: string, label: string, value: (row: T) => number) => ({
    key,
    label,
    numeric: true,
    render: (row: T) => format.format(value(row)),
  })
  type Livestock = MonitoringReport['livestock'][number]
  type Crop = MonitoringReport['crops'][number]
  type District = MonitoringReport['districts'][number]

  return (
    <>
      <Section
        title={`${t('system.report.livestock')} (${format.format(data.livestock.reduce((sum, r) => sum + r.total, 0))})`}
        empty={data.livestock.length === 0}
      >
        <DataTable<Livestock>
          caption={t('system.report.livestock')}
          rows={data.livestock}
          rowKey={(r) => r.species}
          columns={[
            {
              key: 'species',
              label: t('system.report.species'),
              render: (r) => serverName(r.species),
            },
            num('animals', t('system.report.tracked'), (r) => r.animals),
            num('batches', t('system.report.batches'), (r) => r.in_batches),
            num('total', t('system.report.total'), (r) => r.total),
          ]}
        />
      </Section>
      <Section
        title={`${t('system.report.farms')} (${format.format(data.farm_count)})`}
        empty={data.districts.length === 0}
      >
        <DataTable<District>
          caption={t('system.report.farms')}
          rows={data.districts}
          rowKey={(r) => `${r.province}-${r.district}`}
          columns={[
            { key: 'district', label: t('system.report.district'), render: (r) => r.district },
            {
              key: 'province',
              label: t('system.report.province'),
              render: (r) => serverName(r.province),
            },
            num('crop', t('farmTypes.crop.label'), (r) => r.crop),
            num('livestock', t('farmTypes.livestock.label'), (r) => r.livestock),
            num('mixed', t('farmTypes.mixed.label'), (r) => r.mixed),
            num('farms', t('system.report.total'), (r) => r.farms),
          ]}
        />
      </Section>
      <Section title={t('system.report.crops')} empty={data.crops.length === 0}>
        <DataTable<Crop>
          caption={t('system.report.crops')}
          rows={data.crops}
          rowKey={(r) => r.crop}
          columns={[
            { key: 'crop', label: t('system.report.crop'), render: (r) => serverName(r.crop) },
            num('cycles', t('system.report.cycles'), (r) => r.cycles),
            num('farms', t('system.report.farmCount'), (r) => r.farms),
          ]}
        />
      </Section>
    </>
  )
}

function Section({
  title,
  empty,
  children,
}: {
  title: string
  empty: boolean
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold">{title}</h2>
      {empty ? (
        <p className="text-muted-foreground text-sm">{t('system.report.empty')}</p>
      ) : (
        children
      )}
    </section>
  )
}
