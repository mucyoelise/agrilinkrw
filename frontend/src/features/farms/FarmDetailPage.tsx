import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { LoadingState } from '@/components/ui/spinner'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'

import { useArchiveFarm, useFarm } from './api'
import { FarmLoadError } from './FarmFormPages'
import { farmLocationLabel } from './labels'
import { setLastFarmId } from './lastFarm'
import { MembersSection } from './MembersSection'

export function FarmDetailPage() {
  const { t } = useTranslation()
  const farmId = Number(useParams().farmId)
  const farm = useFarm(farmId)
  const archive = useArchiveFarm(farmId)
  const navigate = useNavigate()
  const loadedId = farm.data?.id

  useEffect(() => {
    if (loadedId) setLastFarmId(loadedId)
  }, [loadedId])

  if (farm.isPending) return <LoadingState label={t('common.loading')} />
  if (farm.isError) return <FarmLoadError notFound={isApiError(farm.error, 404)} />

  const data = farm.data
  const canEdit = data.my_role === 'owner' || data.my_role === 'manager'

  function onArchive() {
    if (!window.confirm(t('farms.archive.confirm', { name: data.name }))) return
    archive.mutate(undefined, {
      onSuccess: () => {
        setLastFarmId(null)
        navigate('/farms', { replace: true })
      },
    })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{data.name}</h1>
          <p className="text-muted-foreground mt-1 text-sm">{farmLocationLabel(data)}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Badge variant="secondary">{t(`farmTypes.${data.farm_type}.label`)}</Badge>
            <Badge variant="outline">
              {t('farms.detail.yourRole', { role: t(`farmRoles.${data.my_role}`) })}
            </Badge>
          </div>
        </div>
        {canEdit && (
          <Link to={`/farms/${data.id}/edit`} className={buttonVariants({ variant: 'outline' })}>
            {t('farms.detail.edit')}
          </Link>
        )}
      </div>

      <Alert variant="info">{t('farms.detail.recordsNotice')}</Alert>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <Card aria-labelledby="farm-profile">
          <CardHeader>
            <CardTitle id="farm-profile">{t('farms.detail.profile')}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">{t('farms.form.area')}</dt>
              <dd>
                {data.area_hectares
                  ? t('farms.detail.hectares', { value: Number(data.area_hectares) })
                  : '—'}
              </dd>
              <dt className="text-muted-foreground">{t('farms.form.locationDetails')}</dt>
              <dd>{data.location_details || '—'}</dd>
              <dt className="text-muted-foreground">{t('members.title')}</dt>
              <dd>{data.member_count}</dd>
            </dl>
            {data.description && (
              <p className="mt-4 text-sm whitespace-pre-line">{data.description}</p>
            )}
          </CardContent>
        </Card>

        <MembersSection farm={data} />
      </div>

      {data.my_role === 'owner' && (
        <section aria-labelledby="danger" className="border-destructive/40 rounded-lg border p-4">
          <h2 id="danger" className="font-semibold">
            {t('farms.archive.title')}
          </h2>
          <p className="text-muted-foreground mt-1 text-sm">{t('farms.archive.body')}</p>
          {archive.isError && (
            <Alert variant="error" className="mt-3">
              {toFormErrors(archive.error, t).form}
            </Alert>
          )}
          <Button
            variant="destructive"
            size="sm"
            className="mt-3"
            disabled={archive.isPending}
            onClick={onArchive}
          >
            {t('farms.archive.submit')}
          </Button>
        </section>
      )}
    </div>
  )
}
