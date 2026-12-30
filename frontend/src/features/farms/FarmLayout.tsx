import { Suspense, useEffect, type ComponentType } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Outlet, useLocation, useParams } from 'react-router'

import { HillsArt } from '@/components/layout/HillsArt'
import { Badge } from '@/components/ui/badge'
import {
  ActivityIcon,
  CheckIcon,
  CropIcon,
  FinanceIcon,
  LivestockIcon,
  OrderIcon,
  OverviewIcon,
  PlotIcon,
  SettingsIcon,
} from '@/components/ui/icons'
import { LoadingState } from '@/components/ui/loading'
import { isApiError } from '@/lib/api'
import { cn } from '@/lib/utils'

import { useFarm } from './api'
import type { FarmContext } from './farmContext'
import { FarmLoadError } from './FarmFormPages'
import { farmLocationLabel } from './labels'
import { setLastFarmId } from './lastFarm'
import { farmSection, sectionParam, sectionQuery } from './section'

type NavItem = { to: string; label: string; icon: ComponentType; active: boolean }

/** Workspace for one farm: header, section navigation and the active section. */
export function FarmLayout() {
  const { t } = useTranslation()
  const farmId = Number(useParams().farmId)
  const { pathname, search } = useLocation()
  const farm = useFarm(farmId)
  const loadedId = farm.data?.id

  useEffect(() => {
    if (loadedId) setLastFarmId(loadedId)
  }, [loadedId])

  if (farm.isPending) return <LoadingState shape="page" label={t('common.loading')} />
  if (farm.isError) return <FarmLoadError notFound={isApiError(farm.error, 404)} />

  const data = farm.data
  const canEdit = data.my_role === 'owner' || data.my_role === 'manager'
  const section = farmSection(data.farm_type, pathname, search)
  const context: FarmContext = {
    farm: data,
    canEdit,
    canSeeFinance: canEdit,
    view: data.farm_type === 'mixed' ? sectionParam(search) : null,
  }
  const base = `/farms/${data.id}`
  const query = sectionQuery(data, section)
  const path = pathname.replace(/\/$/, '')
  const under = (to: string) => path === to || path.startsWith(`${to}/`)
  const onBatches =
    under(`${base}/livestock/batches`) || new URLSearchParams(search).get('tab') === 'batches'
  const onCare = under(`${base}/livestock/care`)
  const link = (to: string, label: string, icon: ComponentType): NavItem => ({
    to,
    label,
    icon,
    active: under(to),
  })

  const items: NavItem[] = under(`${base}/finance`)
    ? [
        {
          to: `/finance?farm=${data.id}`,
          label: t('finance.all.title'),
          icon: FinanceIcon,
          active: false,
        },
      ]
    : [
        {
          to: `${base}${query}`,
          label: t('farmNav.overview'),
          icon: OverviewIcon,
          active: path === base,
        },
        ...(section === 'crop'
          ? [
              link(`${base}/plots`, t('farmNav.plots'), PlotIcon),
              link(`${base}/crops`, t('farmNav.crops'), CropIcon),
              link(`${base}/activities`, t('farmNav.activities'), ActivityIcon),
            ]
          : [
              {
                to: `${base}/livestock`,
                label: t('farmNav.animals'),
                icon: LivestockIcon,
                active: under(`${base}/livestock`) && !onBatches && !onCare,
              },
              {
                to: `${base}/livestock?tab=batches`,
                label: t('farmNav.batches'),
                icon: OrderIcon,
                active: onBatches,
              },
              link(`${base}/livestock/care`, t('farmNav.care'), CheckIcon),
            ]),
        {
          to: `${base}/settings${query}`,
          label: t('farmNav.settings'),
          icon: SettingsIcon,
          active: under(`${base}/settings`) || under(`${base}/edit`),
        },
      ]

  return (
    <div className="space-y-6">
      <header className="from-banner-from to-banner-to relative overflow-hidden rounded-xl bg-linear-110 text-white shadow-sm">
        <HillsArt className="absolute right-0 bottom-0 h-full w-3/5 mask-l-from-40%" />
        <div className="relative p-5">
          <p className="text-banner-foreground text-xs font-extrabold tracking-widest uppercase">
            {t(`farmTypes.${data.farm_type}.label`)}
          </p>
          <h1 className="mt-1 text-2xl font-bold">{data.name}</h1>
          <p className="text-banner-foreground mt-1 text-sm">{farmLocationLabel(data)}</p>
          <Badge variant="outline" className="text-foreground mt-3 border-transparent">
            {t('farms.detail.yourRole', { role: t(`farmRoles.${data.my_role}`) })}
          </Badge>
        </div>
      </header>

      <div className="space-y-6">
        <nav aria-label={t('farmNav.label', { name: data.name })} className="min-w-0">
          <ul className="bg-card flex gap-1 rounded-lg border p-1 shadow-sm sm:overflow-x-auto sm:p-1.5">
            {items.map(({ to, label, icon: Icon, active }) => (
              <li key={to} className="min-w-0 flex-1 sm:flex-none sm:shrink-0">
                <Link
                  to={to}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'hover:bg-accent flex h-full min-h-14 flex-col items-center justify-start gap-1 rounded-md px-0.5 py-2 text-center text-xs leading-tight font-medium sm:min-h-10 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm sm:whitespace-nowrap',
                    active
                      ? 'bg-accent text-primary font-bold'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Icon />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0">
          <Suspense fallback={<LoadingState shape="page" label={t('common.loading')} />}>
            <Outlet context={context} />
          </Suspense>
        </div>
      </div>
    </div>
  )
}
