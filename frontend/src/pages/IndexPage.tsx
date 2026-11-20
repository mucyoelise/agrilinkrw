import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router'

import { LoadingState } from '@/components/ui/spinner'
import { useCurrentUser } from '@/features/auth/api'
import { useFarms } from '@/features/farms/api'
import { getLastFarmId } from '@/features/farms/lastFarm'

import { HomePage } from './HomePage'

/** Signed-out visitors see the landing page; signed-in users reopen their last farm. */
export function IndexPage() {
  const { t } = useTranslation()
  const { data: user, isPending } = useCurrentUser()
  if (isPending) return <LoadingState label={t('common.loading')} />
  if (!user) return <HomePage />
  return <SignedInRedirect />
}

function SignedInRedirect() {
  const { t } = useTranslation()
  const farms = useFarms()
  if (farms.isPending) return <LoadingState label={t('common.loading')} />
  const results = farms.data?.results ?? []
  const last = getLastFarmId()
  const target = results.find((f) => f.id === last) ?? (results.length === 1 ? results[0] : null)
  if (target) return <Navigate to={`/farms/${target.id}`} replace />
  return <Navigate to="/farms" replace />
}
