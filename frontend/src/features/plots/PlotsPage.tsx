import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { LoadingState } from '@/components/ui/spinner'
import { EmptyState, LoadError, SectionHeader } from '@/components/ui/states'
import { useFarmContext } from '@/features/farms/farmContext'
import { toFormErrors } from '@/lib/errors'

import { useArchivePlot, usePlots, type Plot } from './api'
import { formatArea } from './format'

export function PlotsPage() {
  const { t, i18n } = useTranslation()
  const { farm, canEdit } = useFarmContext()
  const plots = usePlots(farm.id)
  const archive = useArchivePlot(farm.id)
  const newLink = `/farms/${farm.id}/plots/new`

  function onArchive(plot: Plot) {
    if (!window.confirm(t('plots.archiveConfirm', { name: plot.name }))) return
    archive.mutate(plot.id)
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title={t('plots.title')}
        description={t('plots.description')}
        actions={
          canEdit &&
          (plots.data?.count ?? 0) > 0 && (
            <Link to={newLink} className={buttonVariants()}>
              {t('plots.add')}
            </Link>
          )
        }
      />

      {archive.isError && <Alert variant="error">{toFormErrors(archive.error, t).form}</Alert>}
      {plots.isPending && <LoadingState label={t('common.loading')} />}
      {plots.isError && <LoadError onRetry={() => void plots.refetch()} />}

      {plots.data?.count === 0 && (
        <EmptyState
          title={t('plots.empty.title')}
          body={canEdit ? t('plots.empty.body') : t('plots.empty.bodyWorker')}
          action={
            canEdit && (
              <Link to={newLink} className={buttonVariants()}>
                {t('plots.empty.cta')}
              </Link>
            )
          }
        />
      )}

      {plots.data && plots.data.count > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2">
          {plots.data.results.map((plot) => (
            <li key={plot.id} className="bg-card flex flex-col rounded-lg border p-4 shadow-sm">
              <h3 className="font-semibold">{plot.name}</h3>
              <p className="mt-1 text-sm">
                {formatArea(plot.area_value, plot.area_unit, t, i18n.language)}
                {plot.area_unit !== 'hectare' && (
                  <span className="text-muted-foreground">
                    {' '}
                    ({formatArea(plot.area_hectares, 'hectare', t, i18n.language)})
                  </span>
                )}
              </p>
              {plot.notes && (
                <p className="text-muted-foreground mt-2 line-clamp-3 text-sm whitespace-pre-line">
                  {plot.notes}
                </p>
              )}
              <div className="mt-auto flex flex-wrap gap-2 pt-4">
                <Link
                  to={`/farms/${farm.id}/activities?plot=${plot.id}`}
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  {t('plots.viewActivities')}
                </Link>
                {canEdit && (
                  <>
                    <Link
                      to={`/farms/${farm.id}/plots/${plot.id}/edit`}
                      className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                      aria-label={t('plots.editNamed', { name: plot.name })}
                    >
                      {t('common.edit')}
                    </Link>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={archive.isPending}
                      onClick={() => onArchive(plot)}
                      aria-label={t('plots.archiveNamed', { name: plot.name })}
                    >
                      {t('plots.archive')}
                    </Button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
