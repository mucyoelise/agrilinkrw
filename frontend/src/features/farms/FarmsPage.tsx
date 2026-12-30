import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button-variants'
import { LoadingState } from '@/components/ui/loading'
import { LoadError } from '@/components/ui/states'

import { useFarms, type Farm } from './api'
import { farmLocationLabel } from './labels'
import { sectionQuery, type FarmSection } from './section'

/** Every farm of the user, whatever its type (older links lead here). */
export function FarmsPage() {
  const { t } = useTranslation()
  return (
    <FarmListPage
      title={t('farms.title')}
      add={t('farms.add')}
      addTo="/farms/new"
      empty={{
        title: t('farms.empty.title'),
        body: t('farms.empty.body'),
        cta: t('farms.empty.cta'),
      }}
    />
  )
}

/** Crop Farms: farms that grow crops. */
export const CropFarmsPage = () => <SectionFarmsPage section="crop" />
/** Livestock Farms: farms that keep animals. */
export const LivestockFarmsPage = () => <SectionFarmsPage section="livestock" />

function SectionFarmsPage({ section }: { section: FarmSection }) {
  const { t } = useTranslation()
  return (
    <FarmListPage
      section={section}
      title={t(`sections.${section}.title`)}
      description={t(`sections.${section}.description`)}
      add={t(`sections.${section}.register`)}
      addTo={`/farms/new?type=${section}`}
      empty={{
        title: t(`sections.${section}.emptyTitle`),
        body: t(`sections.${section}.emptyBody`),
        cta: t(`sections.${section}.register`),
      }}
    />
  )
}

function FarmListPage({
  section,
  title,
  description,
  add,
  addTo,
  empty,
}: {
  section?: FarmSection
  title: string
  description?: string
  add: string
  addTo: string
  empty: { title: string; body: string; cta: string }
}) {
  const { t } = useTranslation()
  const farms = useFarms(section)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{title}</h1>
          {description && <p className="text-muted-foreground mt-1 text-sm">{description}</p>}
        </div>
        {farms.data && farms.data.count > 0 && (
          <Link to={addTo} className={buttonVariants()}>
            {add}
          </Link>
        )}
      </div>

      {farms.isPending && <LoadingState label={t('farms.loading')} />}
      {farms.isError && <LoadError onRetry={() => void farms.refetch()} />}
      {farms.data?.count === 0 && (
        <div className="bg-card rounded-lg border border-dashed p-8 text-center">
          <h2 className="text-lg font-bold">{empty.title}</h2>
          <p className="text-muted-foreground mx-auto mt-2 max-w-md text-sm">{empty.body}</p>
          <Link to={addTo} className={buttonVariants({ className: 'mt-5' })}>
            {empty.cta}
          </Link>
        </div>
      )}
      {farms.data && farms.data.count > 0 && (
        <FarmCards farms={farms.data.results} section={section} />
      )}
    </div>
  )
}

export function FarmCards({ farms, section }: { farms: Farm[]; section?: FarmSection }) {
  const { t } = useTranslation()
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {farms.map((farm) => (
        <li key={farm.id}>
          <Link
            to={`/farms/${farm.id}${sectionQuery(farm, section ?? null)}`}
            className="bg-card hover:border-primary block h-full rounded-lg border p-4 shadow-sm transition-colors"
          >
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-bold">{farm.name}</h2>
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
  )
}
