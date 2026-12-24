import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { LoadingState } from '@/components/ui/loading'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'

import { useCurrentUser } from '@/features/auth/api'
import { RoleNeeded } from '@/features/auth/RoleNeeded'

import { FARM_TYPES, useCreateFarm, useFarm, useFarms, useUpdateFarm } from './api'
import { FarmForm } from './FarmForm'
import { setLastFarmId } from './lastFarm'
import { sectionQuery } from './section'

export function CreateFarmPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const create = useCreateFarm()
  const { data: user } = useCurrentUser()
  const farms = useFarms()
  const firstFarm = params.get('first') === '1'
  const type = FARM_TYPES.find((value) => value === params.get('type'))
  const section = type === 'mixed' ? undefined : type
  const isFarmer = user?.roles.includes('farmer')
  // Someone who already owns a farm may add another without the role.
  if (!isFarmer && farms.isPending) return <LoadingState shape="form" label={t('common.loading')} />
  const allowed = isFarmer || farms.data?.results.some((farm) => farm.my_role === 'owner')

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">
          {firstFarm
            ? t('farms.create.firstTitle')
            : section
              ? t(`sections.${section}.register`)
              : t('farms.create.title')}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">{t('farms.create.description')}</p>
      </div>
      {!allowed ? (
        <RoleNeeded to="farm" />
      ) : (
        <FarmForm
          key={type}
          defaultType={type}
          errors={toFormErrors(create.error, t)}
          pending={create.isPending}
          submitLabel={t('farms.create.submit')}
          onSubmit={(input) =>
            create.mutate(input, {
              onSuccess: (farm) => {
                setLastFarmId(farm.id)
                navigate(`/farms/${farm.id}${sectionQuery(farm, section ?? null)}`, {
                  replace: true,
                })
              },
            })
          }
        />
      )}
    </div>
  )
}

export function EditFarmPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const farmId = Number(useParams().farmId)
  const farm = useFarm(farmId)
  const update = useUpdateFarm(farmId)
  const { search } = useLocation()

  if (farm.isPending) return <LoadingState shape="form" label={t('common.loading')} />
  if (farm.isError) return <FarmLoadError notFound={isApiError(farm.error, 404)} />
  if (farm.data.my_role === 'worker') {
    return <Alert variant="error">{t('farms.edit.forbidden')}</Alert>
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h2 className="text-xl font-bold">{t('farms.edit.title', { name: farm.data.name })}</h2>
      <FarmForm
        farm={farm.data}
        errors={toFormErrors(update.error, t)}
        pending={update.isPending}
        submitLabel={t('common.saveChanges')}
        onSubmit={(input) =>
          update.mutate(input, { onSuccess: () => navigate(`/farms/${farmId}/settings${search}`) })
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
