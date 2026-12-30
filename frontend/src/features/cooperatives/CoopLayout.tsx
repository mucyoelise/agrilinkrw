import { useTranslation } from 'react-i18next'
import { Outlet, useSearchParams } from 'react-router'

import { Select } from '@/components/ui/select'
import { LoadingState } from '@/components/ui/loading'
import { LoadError } from '@/components/ui/states'
import { NotFoundPage } from '@/pages/NotFoundPage'

import { managedBy, useMyCooperatives } from './api'

/** Cooperative portal pages, for people who manage at least one cooperative. */
export function CoopLayout() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const mine = useMyCooperatives()
  if (mine.isPending) return <LoadingState shape="page" label={t('common.loading')} />
  if (mine.isError) return <LoadError onRetry={() => void mine.refetch()} />
  const managed = managedBy(mine.data)
  const asked = params.get('coop')
  const current = asked ? managed.find((m) => String(m.cooperative_id) === asked) : managed[0]
  if (!current) return <NotFoundPage />
  const id = current.cooperative_id

  return (
    <div className="space-y-6">
      {managed.length > 1 ? (
        <label className="flex w-fit flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t('coop.portal.choose')}</span>
          <Select className="w-64" value={id} onChange={(e) => setParams({ coop: e.target.value })}>
            {managed.map((m) => (
              <option key={m.cooperative_id} value={m.cooperative_id}>
                {m.name}
              </option>
            ))}
          </Select>
        </label>
      ) : (
        <p className="text-primary text-xs font-extrabold tracking-widest uppercase">
          {current.name}
        </p>
      )}
      {/* The key drops half-typed forms when switching to another cooperative. */}
      <Outlet key={id} context={{ id }} />
    </div>
  )
}
