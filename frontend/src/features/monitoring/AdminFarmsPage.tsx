import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { LoadingState } from '@/components/ui/loading'
import { LoadError, Pager } from '@/components/ui/states'
import { serverName } from '@/i18n/serverNames'
import { formatKigaliDateTime, intlLocale } from '@/lib/format'

import { useAdminFarms } from './api'
import { DataTable } from './DataTable'
import { FilterSelect, SearchForm } from './SearchForm'

const TYPES = ['crop', 'livestock', 'mixed'] as const

/** Every registered farm, read-only and without finance or notes. */
export function AdminFarmsPage() {
  const { t, i18n } = useTranslation()
  const [filters, setFilters] = useState({ q: '', farm_type: '', page: 1 })
  const farms = useAdminFarms(filters)
  const update = (patch: Partial<typeof filters>) =>
    setFilters((current) => ({ ...current, page: 1, ...patch }))
  const number = new Intl.NumberFormat(intlLocale(i18n.language), { maximumFractionDigits: 2 })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{t('system.farms.title')}</h1>
        <p className="text-muted-foreground mt-1 text-sm">{t('system.farms.description')}</p>
      </div>
      <SearchForm label={t('system.farms.search')} onSearch={(q) => update({ q })}>
        <FilterSelect
          label={t('system.farms.type')}
          value={filters.farm_type}
          options={TYPES.map((type) => [type, t(`farmTypes.${type}.label`)])}
          onChange={(farm_type) => update({ farm_type })}
        />
      </SearchForm>
      {farms.isPending && <LoadingState label={t('common.loading')} />}
      {farms.isError && <LoadError onRetry={() => void farms.refetch()} />}
      {farms.data?.count === 0 && (
        <p className="text-muted-foreground text-sm">{t('system.farms.empty')}</p>
      )}
      {farms.data && farms.data.count > 0 && (
        <>
          <DataTable
            caption={t('system.farms.title')}
            rows={farms.data.results}
            rowKey={(farm) => farm.id}
            columns={[
              {
                key: 'name',
                label: t('system.farms.name'),
                render: (f) => (
                  <>
                    <span className="block font-medium">{f.name}</span>
                    <span className="text-muted-foreground block text-xs">
                      {t(`farmTypes.${f.farm_type}.label`)}
                    </span>
                  </>
                ),
              },
              {
                key: 'owner',
                label: t('system.farms.owner'),
                render: (f) => f.owners.join(', ') || '—',
              },
              {
                key: 'location',
                label: t('system.farms.location'),
                render: (f) => `${f.district}, ${serverName(f.province)}`,
              },
              {
                key: 'area',
                label: t('system.farms.area'),
                numeric: true,
                render: (f) => (f.area_hectares ? number.format(Number(f.area_hectares)) : '—'),
              },
              {
                key: 'members',
                label: t('system.farms.members'),
                numeric: true,
                render: (f) => number.format(f.members),
              },
              {
                key: 'plots',
                label: t('system.farms.plots'),
                numeric: true,
                render: (f) => number.format(f.plots),
              },
              {
                key: 'crops',
                label: t('system.farms.crops'),
                numeric: true,
                render: (f) => number.format(f.growing_cycles),
              },
              {
                key: 'animals',
                label: t('system.farms.animals'),
                numeric: true,
                render: (f) => number.format(f.animals),
              },
              {
                key: 'registered',
                label: t('system.farms.registered'),
                render: (f) => formatKigaliDateTime(f.created_at, i18n.language),
              },
            ]}
          />
          <Pager
            page={filters.page}
            count={farms.data.count}
            pageSize={20}
            onPage={(page) => update({ page })}
          />
        </>
      )}
    </div>
  )
}
