import { Suspense, useEffect, type ComponentType } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink, Outlet, useParams } from 'react-router'

import { HillsArt } from '@/components/layout/HillsArt'
import { Badge } from '@/components/ui/badge'
import {
  ActivityIcon,
  CropIcon,
  FinanceIcon,
  LivestockIcon,
  OverviewIcon,
  PlotIcon,
  SettingsIcon,
} from '@/components/ui/icons'
import { LoadingState } from '@/components/ui/spinner'
import { isApiError } from '@/lib/api'
import { cn } from '@/lib/utils'

import { useFarm } from './api'
import type { FarmContext } from './farmContext'
import { FarmLoadError } from './FarmFormPages'
import { farmLocationLabel } from './labels'
import { setLastFarmId } from './lastFarm'

type NavItem = { to: string; label: string; icon: ComponentType; end?: boolean }

/** Workspace for one farm: header, section navigation and the active section. */
export function FarmLayout() {
  const { t } = useTranslation()
  const farmId = Number(useParams().farmId)
  const farm = useFarm(farmId)
  const loadedId = farm.data?.id

  useEffect(() => {
    if (loadedId) setLastFarmId(loadedId)
  }, [loadedId])

  if (farm.isPending) return <LoadingState label={t('common.loading')} />
  if (farm.isError) return <FarmLoadError notFound={isApiError(farm.error, 404)} />

  const data = farm.data
  const canEdit = data.my_role === 'owner' || data.my_role === 'manager'
  const context: FarmContext = { farm: data, canEdit, canSeeFinance: canEdit }
  const base = `/farms/${data.id}`
  const items: NavItem[] = [
    { to: base, label: t('farmNav.overview'), icon: OverviewIcon, end: true },
    { to: `${base}/plots`, label: t('farmNav.plots'), icon: PlotIcon },
    ...(data.farm_type !== 'livestock'
      ? [{ to: `${base}/crops`, label: t('farmNav.crops'), icon: CropIcon }]
      : []),
    ...(data.farm_type !== 'crop'
      ? [{ to: `${base}/livestock`, label: t('farmNav.livestock'), icon: LivestockIcon }]
      : []),
    { to: `${base}/activities`, label: t('farmNav.activities'), icon: ActivityIcon },
    ...(context.canSeeFinance
      ? [{ to: `${base}/finance`, label: t('farmNav.finance'), icon: FinanceIcon }]
      : []),
    { to: `${base}/settings`, label: t('farmNav.settings'), icon: SettingsIcon },
  ]

  return (
    <div className="space-y-6">
      <header className="bg-card relative overflow-hidden rounded-xl border shadow-sm">
        <HillsArt className="absolute inset-x-0 bottom-0 h-24 w-full sm:h-28" />
        <div className="relative px-5 pt-5 pb-20 sm:pb-24">
          <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
            {t(`farmTypes.${data.farm_type}.label`)}
          </p>
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl">{data.name}</h1>
          <p className="text-muted-foreground mt-1 text-sm">{farmLocationLabel(data)}</p>
          <Badge variant="outline" className="bg-card/80 mt-3">
            {t('farms.detail.yourRole', { role: t(`farmRoles.${data.my_role}`) })}
          </Badge>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <nav aria-label={t('farmNav.label', { name: data.name })} className="min-w-0">
          <ul className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 lg:sticky lg:top-32 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
            {items.map(({ to, label, icon: Icon, end }) => (
              <li key={to} className="shrink-0">
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cn(
                      'hover:bg-accent flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-medium whitespace-nowrap',
                      isActive
                        ? 'bg-accent text-accent-foreground'
                        : 'text-muted-foreground hover:text-foreground',
                    )
                  }
                >
                  <Icon />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0">
          <Suspense fallback={<LoadingState label={t('common.loading')} />}>
            <Outlet context={context} />
          </Suspense>
        </div>
      </div>
    </div>
  )
}
