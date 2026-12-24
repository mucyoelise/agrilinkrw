import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router'

import { LoadingState } from '@/components/ui/spinner'
import { useCurrentUser } from '@/features/auth/api'
import { homeFor } from '@/features/portals/portal'

import { HomePage } from './HomePage'

/** Signed-out visitors see the landing page; signed-in people open the portal they last chose. */
export function IndexPage() {
  const { t } = useTranslation()
  const { data: user, isPending } = useCurrentUser()
  if (isPending) return <LoadingState label={t('common.loading')} />
  if (!user) return <HomePage />
  return <Navigate to={homeFor(user)} replace />
}
