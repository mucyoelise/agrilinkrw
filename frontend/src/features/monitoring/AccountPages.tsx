import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { LoadingState } from '@/components/ui/loading'
import { LoadError, Pager } from '@/components/ui/states'
import { PLATFORM_ROLES } from '@/features/auth/api'
import { toFormErrors } from '@/lib/errors'
import { formatKigaliDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

import { useAdminAccounts, useDecideRegistration, useMonitoring, type AdminAccount } from './api'
import { CooperativeApplications } from './CooperativeApplications'
import { RoleRequests } from './RoleRequests'
import { DataTable } from './DataTable'
import { FilterSelect, SearchForm } from './SearchForm'

const TABS = ['pending', 'rejected'] as const

function EmailBadge({ account }: { account: AdminAccount }) {
  const { t } = useTranslation()
  return (
    <Badge variant={account.email_verified ? 'success' : 'warning'}>
      {t(account.email_verified ? 'system.people.confirmed' : 'system.people.unconfirmed')}
    </Badge>
  )
}

const KINDS = ['people', 'roles', 'cooperatives'] as const

/** Everything waiting for a decision: new people, role requests and cooperatives. */
export function RegistrationsPage() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const kind = KINDS.find((value) => value === params.get('kind')) ?? 'people'
  const totals = useMonitoring(true).data
  const waiting = {
    people: totals?.users.pending ?? 0,
    roles: totals?.users.role_requests ?? 0,
    cooperatives: totals?.cooperatives?.pending ?? 0,
  }
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t('system.registrations.title')}</h1>
      <div className="flex flex-wrap gap-2 border-b">
        {KINDS.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={kind === value}
            className={cn(
              'min-h-10 border-b-2 px-3 text-sm font-medium',
              kind === value
                ? 'border-primary text-primary font-bold'
                : 'text-muted-foreground border-transparent',
            )}
            onClick={() => setParams(value === 'people' ? {} : { kind: value }, { replace: true })}
          >
            {t(`system.registrations.kinds.${value}`)}
            {waiting[value] > 0 && ` (${waiting[value]})`}
          </button>
        ))}
      </div>
      {kind === 'people' && <PeopleRegistrations />}
      {kind === 'roles' && <RoleRequests />}
      {kind === 'cooperatives' && <CooperativeApplications />}
    </div>
  )
}

/** Approve or reject people who want an account. */
function PeopleRegistrations() {
  const { t, i18n } = useTranslation()
  const [status, setStatus] = useState<(typeof TABS)[number]>('pending')
  const [page, setPage] = useState(1)
  const [message, setMessage] = useState('')
  const accounts = useAdminAccounts({ status, page })
  const decide = useDecideRegistration()
  const error = toFormErrors(decide.error, t).form

  function onDecide(account: AdminAccount, decision: 'approve' | 'reject') {
    setMessage('')
    decide.mutate(
      { id: account.id, decision },
      {
        onSuccess: () => {
          setPage(1)
          setMessage(
            t(`system.registrations.${decision === 'approve' ? 'approved' : 'rejected'}`, {
              name: account.full_name || account.email,
            }),
          )
        },
      },
    )
  }

  return (
    <div className="space-y-6">
      <p className="text-muted-foreground text-sm">{t('system.registrations.description')}</p>
      <div className="bg-muted flex w-fit rounded-md p-1">
        {TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            aria-pressed={status === tab}
            className={cn(
              'min-h-9 rounded-sm px-3 text-sm font-medium',
              status === tab ? 'bg-card shadow-xs' : 'text-muted-foreground',
            )}
            onClick={() => {
              setStatus(tab)
              setPage(1)
            }}
          >
            {t(`system.status.${tab}`)}
          </button>
        ))}
      </div>
      {message && <Alert variant="success">{message}</Alert>}
      {error && <Alert variant="error">{error}</Alert>}
      {accounts.isPending && <LoadingState label={t('common.loading')} />}
      {accounts.isError && <LoadError onRetry={() => void accounts.refetch()} />}
      {accounts.data?.count === 0 && (
        <p className="bg-card text-muted-foreground rounded-lg border border-dashed p-8 text-center text-sm">
          {t(`system.registrations.${status === 'pending' ? 'empty' : 'emptyRejected'}`)}
        </p>
      )}
      {accounts.data && accounts.data.count > 0 && (
        <>
          <ul className="bg-card divide-y rounded-lg border shadow-sm">
            {accounts.data.results.map((account) => {
              const name = account.full_name || account.email
              return (
                <li key={account.id} className="flex flex-wrap items-center gap-4 p-4">
                  <div className="min-w-0 flex-1 basis-64 space-y-1 text-sm">
                    <p className="text-base font-bold break-words">{name}</p>
                    <p className="flex flex-wrap items-center gap-2 break-all">
                      {account.email} <EmailBadge account={account} />
                    </p>
                    {account.phone_number && <p>{account.phone_number}</p>}
                    <p className="text-muted-foreground text-xs">
                      {account.roles.map((role) => t(`roles.${role}.label`)).join(', ') ||
                        t('system.registrations.noRoles')}{' '}
                      ·{' '}
                      {t('system.registrations.registered', {
                        date: formatKigaliDateTime(account.date_joined, i18n.language),
                      })}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      disabled={decide.isPending}
                      aria-label={t('system.registrations.approveName', { name })}
                      onClick={() => onDecide(account, 'approve')}
                    >
                      {t('system.registrations.approve')}
                    </Button>
                    {account.approval_status === 'pending' && (
                      <Button
                        variant="outline"
                        disabled={decide.isPending}
                        aria-label={t('system.registrations.rejectName', { name })}
                        onClick={() => onDecide(account, 'reject')}
                      >
                        {t('system.registrations.reject')}
                      </Button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
          <Pager page={page} count={accounts.data.count} pageSize={20} onPage={setPage} />
        </>
      )}
    </div>
  )
}

/** Approved accounts with their confirmation state and farms. */
export function PeoplePage() {
  const { t, i18n } = useTranslation()
  const [filters, setFilters] = useState({ q: '', role: '', email_verified: '', page: 1 })
  const accounts = useAdminAccounts({ status: 'approved', ...filters })
  const update = (patch: Partial<typeof filters>) =>
    setFilters((current) => ({ ...current, page: 1, ...patch }))

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{t('system.people.title')}</h1>
        <p className="text-muted-foreground mt-1 text-sm">{t('system.people.description')}</p>
      </div>
      <SearchForm label={t('system.people.search')} onSearch={(q) => update({ q })}>
        <FilterSelect
          label={t('system.people.role')}
          value={filters.role}
          options={PLATFORM_ROLES.map((role) => [role, t(`roles.${role}.label`)])}
          onChange={(role) => update({ role })}
        />
        <FilterSelect
          label={t('system.people.email')}
          value={filters.email_verified}
          options={[
            ['true', t('system.people.confirmed')],
            ['false', t('system.people.unconfirmed')],
          ]}
          onChange={(email_verified) => update({ email_verified })}
        />
      </SearchForm>
      {accounts.isPending && <LoadingState label={t('common.loading')} />}
      {accounts.isError && <LoadError onRetry={() => void accounts.refetch()} />}
      {accounts.data?.count === 0 && (
        <p className="text-muted-foreground text-sm">{t('system.people.empty')}</p>
      )}
      {accounts.data && accounts.data.count > 0 && (
        <>
          <DataTable
            caption={t('system.people.title')}
            rows={accounts.data.results}
            rowKey={(account) => account.id}
            columns={[
              {
                key: 'name',
                label: t('system.people.name'),
                render: (a) => (
                  <>
                    <span className="block font-medium">{a.full_name || '—'}</span>
                    <span className="text-muted-foreground block text-xs">{a.email}</span>
                    {a.phone_number && (
                      <span className="text-muted-foreground block text-xs">{a.phone_number}</span>
                    )}
                  </>
                ),
              },
              {
                key: 'email',
                label: t('system.people.email'),
                render: (a) => (
                  <span className="flex flex-wrap gap-1">
                    <EmailBadge account={a} />
                    {!a.is_active && (
                      <Badge variant="destructive">{t('system.status.deactivated')}</Badge>
                    )}
                  </span>
                ),
              },
              {
                key: 'roles',
                label: t('system.people.roles'),
                render: (a) =>
                  [
                    ...(a.is_system_admin ? [t('system.people.admin')] : []),
                    ...a.roles.map((role) => t(`roles.${role}.label`)),
                  ].join(', ') || t('system.people.none'),
              },
              {
                key: 'farms',
                label: t('system.people.farms'),
                render: (a) =>
                  a.farms.length === 0 ? (
                    <span className="text-muted-foreground">{t('system.people.none')}</span>
                  ) : (
                    <ul>
                      {a.farms.map((farm) => (
                        <li key={farm.id}>
                          {farm.name}{' '}
                          <span className="text-muted-foreground text-xs">
                            ({t(`farmRoles.${farm.role}`)})
                          </span>
                        </li>
                      ))}
                    </ul>
                  ),
              },
              {
                key: 'login',
                label: t('system.people.lastLogin'),
                render: (a) =>
                  a.last_login
                    ? formatKigaliDateTime(a.last_login, i18n.language)
                    : t('system.people.never'),
              },
            ]}
          />
          <Pager
            page={filters.page}
            count={accounts.data.count}
            pageSize={20}
            onPage={(page) => update({ page })}
          />
        </>
      )}
    </div>
  )
}
