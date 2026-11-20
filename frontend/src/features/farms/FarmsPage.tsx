import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { LoadingState } from '@/components/ui/spinner'

import { useFarms } from './api'
import { farmLocationLabel } from './labels'

export function FarmsPage() {
  const { t } = useTranslation()
  const farms = useFarms()

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('farms.title')}</h1>
        {farms.data && farms.data.count > 0 && (
          <Link to="/farms/new" className={buttonVariants()}>
            {t('farms.add')}
          </Link>
        )}
      </div>

      {farms.isPending && <LoadingState label={t('farms.loading')} />}
      {farms.isError && (
        <Alert variant="error" className="flex flex-wrap items-center gap-3">
          {t('errors.loadFailed')}
          <Button size="sm" variant="outline" onClick={() => void farms.refetch()}>
            {t('common.retry')}
          </Button>
        </Alert>
      )}

      {farms.data?.count === 0 && (
        <div className="bg-card rounded-lg border border-dashed p-8 text-center">
          <h2 className="text-lg font-semibold">{t('farms.empty.title')}</h2>
          <p className="text-muted-foreground mx-auto mt-2 max-w-md text-sm">
            {t('farms.empty.body')}
          </p>
          <Link to="/farms/new" className={buttonVariants({ className: 'mt-5' })}>
            {t('farms.empty.cta')}
          </Link>
        </div>
      )}

      {farms.data && farms.data.count > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {farms.data.results.map((farm) => (
            <li key={farm.id}>
              <Link
                to={`/farms/${farm.id}`}
                className="bg-card hover:border-primary block h-full rounded-lg border p-4 shadow-sm transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-semibold">{farm.name}</h2>
                  <Badge variant="outline">{t(`farmRoles.${farm.my_role}`)}</Badge>
                </div>
                <p className="text-muted-foreground mt-1 text-sm">{farmLocationLabel(farm)}</p>
                <Badge variant="secondary" className="mt-3">
                  {t(`farmTypes.${farm.farm_type}.label`)}
                </Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
