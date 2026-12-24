import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { toFormErrors } from '@/lib/errors'

import { useArchiveFarm } from './api'
import { useFarmContext } from './farmContext'
import { setLastFarmId } from './lastFarm'
import { MembersSection } from './MembersSection'

/** Farm profile, members and archiving. */
export function FarmSettingsPage() {
  const { t } = useTranslation()
  const { farm, canEdit } = useFarmContext()
  const archive = useArchiveFarm(farm.id)
  const navigate = useNavigate()
  const { search } = useLocation()

  function onArchive() {
    if (!window.confirm(t('farms.archive.confirm', { name: farm.name }))) return
    archive.mutate(undefined, {
      onSuccess: () => {
        setLastFarmId(null)
        navigate('/farms', { replace: true })
      },
    })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">{t('farmNav.settings')}</h2>
        {canEdit && (
          <Link
            to={`/farms/${farm.id}/edit${search}`}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('farms.detail.edit')}
          </Link>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_1.4fr]">
        <Card aria-labelledby="farm-profile">
          <CardHeader>
            <CardTitle id="farm-profile">{t('farms.detail.profile')}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">{t('farms.form.area')}</dt>
              <dd>
                {farm.area_hectares
                  ? t('farms.detail.hectares', { value: Number(farm.area_hectares) })
                  : '—'}
              </dd>
              <dt className="text-muted-foreground">{t('farms.form.locationDetails')}</dt>
              <dd>{farm.location_details || '—'}</dd>
              <dt className="text-muted-foreground">{t('members.title')}</dt>
              <dd>{farm.member_count}</dd>
            </dl>
            {farm.description && (
              <p className="mt-4 text-sm whitespace-pre-line">{farm.description}</p>
            )}
          </CardContent>
        </Card>

        <MembersSection farm={farm} />
      </div>

      {farm.my_role === 'owner' && (
        <section aria-labelledby="danger" className="border-destructive/40 rounded-lg border p-4">
          <h2 id="danger" className="font-bold">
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
