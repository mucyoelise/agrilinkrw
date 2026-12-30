import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import {
  CheckIcon,
  CommunityIcon,
  CooperativeIcon,
  PlotIcon,
  AlertIcon,
} from '@/components/ui/icons'
import { LoadingState } from '@/components/ui/loading'
import { LoadError, Pager } from '@/components/ui/states'
import { StatCard } from '@/features/dashboard/StatCard'
import { serverName } from '@/i18n/serverNames'
import { toFormErrors } from '@/lib/errors'
import { formatKigaliDateTime, intlLocale } from '@/lib/format'

import {
  useAdminCooperatives,
  useMonitoring,
  useSuspendCooperative,
  type AdminCooperative,
} from './api'
import { DataTable } from './DataTable'
import { FilterSelect, SearchForm } from './SearchForm'

/** Every approved cooperative with its totals; applications are decided under Registrations. */
export function AdminCooperativesPage() {
  const { t, i18n } = useTranslation()
  const [filters, setFilters] = useState({ q: '', suspended: '', page: 1 })
  const list = useAdminCooperatives({ status: 'approved', ...filters })
  const totals = useMonitoring(true).data?.cooperatives
  const update = (patch: Partial<typeof filters>) =>
    setFilters((current) => ({ ...current, page: 1, ...patch }))
  const suspend = useSuspendCooperative()
  const [message, setMessage] = useState('')

  function onToggle({ id, name, suspended }: AdminCooperative) {
    const action = suspended ? 'lift' : 'suspend'
    if (!window.confirm(t(`system.cooperatives.suspension.${action}Confirm`, { name }))) return
    setMessage('')
    suspend.mutate(
      { id, suspended: !suspended },
      {
        onSuccess: () => setMessage(t(`system.cooperatives.suspension.${action}Done`, { name })),
      },
    )
  }

  const format = new Intl.NumberFormat(intlLocale(i18n.language))
  const number = (value: number) => format.format(value)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('system.cooperatives.title')}</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {t('system.cooperatives.listDescription')}
          </p>
        </div>
        {totals && totals.pending > 0 && (
          <Link to="/system/registrations?kind=cooperatives" className={buttonVariants()}>
            {t('system.cooperatives.waiting')}
          </Link>
        )}
      </div>
      {totals && (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] sm:gap-4">
          <StatCard
            icon={CooperativeIcon}
            label={t('system.cooperatives.totals.total')}
            value={number(totals.approved)}
            detail={t('system.cooperatives.totals.totalDetail', {
              recent: number(totals.new_last_7_days),
              districts: number(totals.districts),
            })}
          />
          <StatCard
            icon={CommunityIcon}
            label={t('system.cooperatives.totals.members')}
            value={number(totals.members)}
            detail={t('system.cooperatives.totals.membersDetail')}
          />
          <StatCard
            icon={PlotIcon}
            label={t('system.cooperatives.totals.centres')}
            value={number(totals.centres)}
            detail={t('system.cooperatives.totals.centresDetail')}
          />
          <StatCard
            icon={CheckIcon}
            label={t('system.cooperatives.totals.pending')}
            value={number(totals.pending)}
            detail={t('system.cooperatives.totals.pendingDetail')}
            tone={totals.pending > 0 ? 'warning' : undefined}
          />
          <StatCard
            icon={AlertIcon}
            label={t('system.cooperatives.totals.suspended')}
            value={number(totals.suspended)}
            detail={t('system.cooperatives.totals.suspendedDetail')}
          />
        </dl>
      )}
      <SearchForm label={t('system.cooperatives.search')} onSearch={(q) => update({ q })}>
        <FilterSelect
          label={t('system.cooperatives.state')}
          value={filters.suspended}
          options={[
            ['false', t('system.cooperatives.active')],
            ['true', t('coop.suspended')],
          ]}
          onChange={(suspended) => update({ suspended })}
        />
      </SearchForm>
      {message && <Alert variant="success">{message}</Alert>}
      {suspend.isError && <Alert variant="error">{toFormErrors(suspend.error, t).form}</Alert>}
      {list.isPending && <LoadingState label={t('common.loading')} />}
      {list.isError && <LoadError onRetry={() => void list.refetch()} />}
      {list.data?.count === 0 && (
        <p className="text-muted-foreground text-sm">{t('system.cooperatives.noMatch')}</p>
      )}
      {list.data && list.data.count > 0 && (
        <>
          <DataTable
            caption={t('system.cooperatives.title')}
            rows={list.data.results}
            rowKey={(c) => c.id}
            columns={[
              {
                key: 'name',
                label: t('system.cooperatives.name'),
                render: (c) => (
                  <>
                    <span className="block font-medium">{c.name}</span>
                    {c.registration_number && (
                      <span className="text-muted-foreground block text-xs">
                        {c.registration_number}
                      </span>
                    )}
                    {c.suspended && <Badge variant="destructive">{t('coop.suspended')}</Badge>}
                  </>
                ),
              },
              {
                key: 'location',
                label: t('system.cooperatives.location'),
                render: (c) => `${c.district}, ${serverName(c.province)}`,
              },
              {
                key: 'applicant',
                label: t('system.cooperatives.registeredBy'),
                render: (c) =>
                  c.applicant ? (
                    <>
                      <span className="block">{c.applicant.full_name || '—'}</span>
                      <span className="text-muted-foreground block text-xs">
                        {c.applicant.phone_number || c.applicant.email}
                      </span>
                    </>
                  ) : (
                    '—'
                  ),
              },
              ...(
                [
                  ['members', 'members'],
                  ['managers', 'managers'],
                  ['requests', 'join_requests'],
                  ['centres', 'centres'],
                  ['announcements', 'announcements'],
                ] as const
              ).map(([label, field]) => ({
                key: field,
                label: t(`system.cooperatives.${label}`),
                numeric: true,
                render: (c: AdminCooperative) => number(c[field]),
              })),
              {
                key: 'approved',
                label: t('system.cooperatives.approvedOn'),
                render: (c) =>
                  c.decided_at ? formatKigaliDateTime(c.decided_at, i18n.language) : '—',
              },
              {
                key: 'action',
                label: t('system.cooperatives.suspension.action'),
                render: (c) => {
                  const action = c.suspended ? 'lift' : 'suspend'
                  return (
                    <Button
                      size="sm"
                      variant="outline"
                      className="whitespace-nowrap"
                      disabled={suspend.isPending}
                      aria-label={t(`system.cooperatives.suspension.${action}Name`, {
                        name: c.name,
                      })}
                      onClick={() => onToggle(c)}
                    >
                      {t(`system.cooperatives.suspension.${action}`)}
                    </Button>
                  )
                },
              },
            ]}
          />
          <Pager
            page={filters.page}
            count={list.data.count}
            pageSize={20}
            onPage={(page) => update({ page })}
          />
        </>
      )}
    </div>
  )
}
