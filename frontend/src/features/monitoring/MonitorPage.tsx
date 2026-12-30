import type { ComponentType, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  AccountIcon,
  CooperativeIcon,
  MarketIcon,
  OrderIcon,
  PlotIcon,
  TransportIcon,
} from '@/components/ui/icons'
import { LoadingState } from '@/components/ui/loading'
import { LoadError } from '@/components/ui/states'
import { PLATFORM_ROLES } from '@/features/auth/api'
import { formatKigaliDateTime, intlLocale } from '@/lib/format'

import { useMonitoring, type MonitoringOverview } from './api'
import { SignupsChart } from './SignupsChart'

/** Home page of the system administrator portal. */
export function MonitorPage() {
  const { t, i18n } = useTranslation()
  const overview = useMonitoring(true)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('monitor.title')}</h1>
          <p className="text-muted-foreground mt-1 text-sm">{t('monitor.intro')}</p>
          {overview.data && (
            <p className="text-muted-foreground mt-1 text-xs">
              {t('monitor.updated', {
                time: formatKigaliDateTime(overview.data.generated_at, i18n.language),
              })}
            </p>
          )}
        </div>
        <Button
          variant="outline"
          disabled={overview.isFetching}
          onClick={() => void overview.refetch()}
        >
          {t('monitor.refresh')}
        </Button>
      </div>
      {overview.isPending && <LoadingState shape="stats" label={t('common.loading')} />}
      {overview.isError && <LoadError onRetry={() => void overview.refetch()} />}
      {overview.data && <Overview data={overview.data} failed={overview.isError} />}
    </div>
  )
}

function Overview({ data, failed }: { data: MonitoringOverview; failed: boolean }) {
  const { t, i18n } = useTranslation()
  const number = (value: number, digits = 0) =>
    new Intl.NumberFormat(intlLocale(i18n.language), { maximumFractionDigits: digits }).format(
      value,
    )
  const { system, users, farms, marketplace, transport, community } = data
  const { orders } = marketplace
  const newAccounts = data.signups.reduce((sum, day) => sum + day.count, 0)
  const attention = [
    {
      key: 'registrations',
      count: users.pending,
      to: '/system/registrations',
      action: t('monitor.attention.registrationsAction'),
    },
    {
      key: 'roles',
      count: users.role_requests ?? 0,
      to: '/system/registrations?kind=roles',
      action: t('monitor.attention.rolesAction'),
    },
    {
      key: 'cooperatives',
      count: data.cooperatives?.pending ?? 0,
      to: '/system/registrations?kind=cooperatives',
      action: t('monitor.attention.cooperativesAction'),
    },
    {
      key: 'reports',
      count: community.open_reports,
      to: '/community/moderation',
      action: t('monitor.attention.reportsAction'),
    },
    {
      key: 'shops',
      count: marketplace.shops.not_reviewed,
      to: '/system/reviews?kind=shop',
      action: t('monitor.attention.shopsAction'),
    },
    {
      key: 'providers',
      count: transport.providers.not_reviewed,
      to: '/system/reviews?kind=transport',
      action: t('monitor.attention.providersAction'),
    },
    { key: 'unconfirmed', count: users.unconfirmed_email },
  ].filter((item) => item.count > 0)

  return (
    <>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] sm:gap-4">
        <Stat
          icon={AccountIcon}
          label={t('monitor.stats.users')}
          value={number(users.total)}
          detail={t('monitor.stats.usersDetail', {
            recent: number(users.new_last_7_days),
            active: number(users.signed_in_last_30_days),
          })}
        />
        <Stat
          icon={PlotIcon}
          label={t('monitor.stats.farms')}
          value={number(farms.total)}
          detail={t('monitor.stats.farmsDetail', { recent: number(farms.new_last_7_days) })}
        />
        {data.cooperatives && (
          <Stat
            icon={CooperativeIcon}
            label={t('monitor.stats.cooperatives')}
            value={number(data.cooperatives.approved)}
            detail={t('monitor.stats.cooperativesDetail', {
              members: number(data.cooperatives.members),
            })}
          />
        )}
        <Stat
          icon={MarketIcon}
          label={t('monitor.stats.listings')}
          value={number(marketplace.published_listings)}
          detail={t('monitor.stats.listingsDetail', { shops: number(marketplace.shops.total) })}
        />
        <Stat
          icon={OrderIcon}
          label={t('monitor.stats.orders')}
          value={number(orders.confirmed + orders.fulfilled + orders.completed + orders.cancelled)}
          detail={t('monitor.stats.ordersDetail', {
            open: number(orders.confirmed + orders.fulfilled),
          })}
        />
        <Stat
          icon={TransportIcon}
          label={t('monitor.stats.transport')}
          value={number(transport.total_requests)}
          detail={t('monitor.stats.transportDetail', {
            open: number(transport.open_requests),
            providers: number(transport.providers.total),
          })}
        />
      </dl>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel id="monitor-attention" title={t('monitor.attention.title')}>
          {attention.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t('monitor.attention.none')}</p>
          ) : (
            <>
              <ul className="divide-y text-sm">
                {attention.map((item) => (
                  <li key={item.key} className="flex flex-wrap items-center gap-3 py-2.5">
                    <Badge variant="warning">{number(item.count)}</Badge>
                    <span className="flex-1">{t(`monitor.attention.${item.key}`)}</span>
                    {item.to && (
                      <Link
                        to={item.to}
                        className="text-primary font-medium underline underline-offset-4 hover:decoration-2"
                      >
                        {item.action}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>

        <Panel
          id="monitor-system"
          title={t('monitor.system.title')}
          aside={!failed && <Badge variant="success">{t('monitor.system.operational')}</Badge>}
        >
          <Rows
            rows={[
              [
                t('monitor.system.latency'),
                t('monitor.system.latencyValue', { value: number(system.database_latency_ms, 1) }),
              ],
              [
                t('monitor.system.size'),
                t('monitor.system.sizeValue', {
                  value: number(system.database_size_bytes / 1024 ** 2, 1),
                }),
              ],
              [
                t('monitor.system.email'),
                t(`monitor.system.emailProviders.${system.email_provider}`),
              ],
              [t('monitor.system.storage'), t(`monitor.system.storages.${system.media_storage}`)],
              [
                t('monitor.system.registration'),
                t(`monitor.system.${system.registration_restricted ? 'restricted' : 'open'}`),
              ],
              [
                t('monitor.system.mode'),
                t(`monitor.system.${system.debug ? 'debug' : 'production'}`),
              ],
              [t('monitor.system.version'), system.version],
            ]}
          />
        </Panel>

        <Panel
          id="monitor-signups"
          title={t('monitor.signups.title')}
          description={t('monitor.signups.total', { count: newAccounts })}
        >
          <SignupsChart days={data.signups} />
        </Panel>

        <Panel
          id="monitor-accounts"
          title={t('monitor.accounts.title')}
          description={t('monitor.accounts.note')}
        >
          <Rows
            rows={[
              ...PLATFORM_ROLES.map((role): Row => [
                t(`roles.${role}.label`),
                number(users.by_role[role]),
              ]),
              [t('monitor.accounts.admins'), number(users.administrators)],
              [t('monitor.accounts.deactivated'), number(users.deactivated)],
            ]}
          />
        </Panel>

        <Panel id="monitor-farms" title={t('monitor.farms.title')}>
          <Rows
            rows={[
              ...(['crop', 'livestock', 'mixed'] as const).map((type): Row => [
                t(`farmTypes.${type}.label`),
                number(farms.by_type[type]),
              ]),
              [t('monitor.farms.cycles'), number(farms.growing_cycles)],
              [t('monitor.farms.animals'), number(farms.tracked_animals)],
              [t('monitor.farms.batches'), number(farms.animal_batches)],
            ]}
          />
        </Panel>

        <Panel id="monitor-orders" title={t('monitor.orders.title')}>
          <Rows
            rows={[
              ...(['confirmed', 'fulfilled', 'completed', 'cancelled'] as const).map(
                (status): Row => [t(`orderStatuses.${status}`), number(orders[status])],
              ),
              [t('monitor.orders.inquiries'), number(marketplace.inquiries_waiting)],
              [t('monitor.orders.suspended'), number(marketplace.shops.suspended)],
            ]}
          />
        </Panel>

        <Panel id="monitor-community" title={t('monitor.community.title')}>
          <Rows
            rows={[
              [t('monitor.community.articles'), number(community.published_articles)],
              [t('monitor.community.questions'), number(community.questions)],
              [t('monitor.attention.reports'), number(community.open_reports)],
            ]}
          />
        </Panel>
      </div>
    </>
  )
}

function Stat({
  icon: Icon,
  label,
  value,
  detail,
}: {
  icon: ComponentType
  label: string
  value: string
  detail: string
}) {
  return (
    <div className="bg-card min-w-0 rounded-lg border p-3 shadow-sm sm:p-4">
      <dt className="text-muted-foreground flex items-center justify-between gap-2 text-sm">
        {label}
        <span className="bg-secondary text-primary flex size-8 shrink-0 items-center justify-center rounded-md sm:size-9">
          <Icon />
        </span>
      </dt>
      <dd>
        <span className="mt-1 block text-lg font-bold tracking-tight break-words sm:text-2xl">
          {value}
        </span>
        <span className="text-muted-foreground mt-1 block text-xs">{detail}</span>
      </dd>
    </div>
  )
}

function Panel({
  id,
  title,
  description,
  aside,
  children,
}: {
  id: string
  title: string
  description?: string
  aside?: ReactNode
  children: ReactNode
}) {
  return (
    <Card aria-labelledby={id}>
      <CardHeader className="flex-row items-start justify-between">
        <div>
          <CardTitle id={id}>{title}</CardTitle>
          {description && <CardDescription className="mt-1">{description}</CardDescription>}
        </div>
        {aside}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

type Row = [label: string, value: string]

function Rows({ rows }: { rows: Row[] }) {
  return (
    <dl className="divide-y text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 py-2">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="text-right font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
