import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { LoadingState } from '@/components/ui/spinner'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'

import { useCreateFarm, useFarm, useUpdateFarm } from './api'
import { FarmForm } from './FarmForm'
import { setLastFarmId } from './lastFarm'

export function CreateFarmPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const create = useCreateFarm()
  const firstFarm = params.get('first') === '1'

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">
          {firstFarm ? t('farms.create.firstTitle') : t('farms.create.title')}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">{t('farms.create.description')}</p>
      </div>
      <FarmForm
        errors={toFormErrors(create.error, t)}
        pending={create.isPending}
        submitLabel={t('farms.create.submit')}
        onSubmit={(input) =>
          create.mutate(input, {
            onSuccess: (farm) => {
              setLastFarmId(farm.id)
              navigate(`/farms/${farm.id}`, { replace: true })
            },
          })
        }
      />
    </div>
  )
}

export function EditFarmPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const farmId = Number(useParams().farmId)
  const farm = useFarm(farmId)
  const update = useUpdateFarm(farmId)

  if (farm.isPending) return <LoadingState label={t('common.loading')} />
  if (farm.isError) return <FarmLoadError notFound={isApiError(farm.error, 404)} />
  if (farm.data.my_role === 'worker') {
    return <Alert variant="error">{t('farms.edit.forbidden')}</Alert>
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h2 className="text-xl font-semibold">{t('farms.edit.title', { name: farm.data.name })}</h2>
      <FarmForm
        farm={farm.data}
        errors={toFormErrors(update.error, t)}
        pending={update.isPending}
        submitLabel={t('common.saveChanges')}
        onSubmit={(input) =>
          update.mutate(input, { onSuccess: () => navigate(`/farms/${farmId}/settings`) })
        }
      />
    </div>
  )
}

export function FarmLoadError({ notFound }: { notFound: boolean }) {
  const { t } = useTranslation()
  return (
    <div className="space-y-4">
      <Alert variant="error">{notFound ? t('farms.notFound') : t('errors.loadFailed')}</Alert>
      <Link to="/farms" className="text-primary underline underline-offset-4 hover:decoration-2">
        {t('farms.backToList')}
      </Link>
    </div>
  )
}
