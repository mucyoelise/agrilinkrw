import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation } from 'react-router'

import { LoadingState } from '@/components/ui/spinner'

import { useCurrentUser } from './api'
import { safeNext } from './redirect'

export function RequireAuth({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const location = useLocation()
  const { data: user, isPending, isError } = useCurrentUser()

  if (isPending) return <LoadingState label={t('common.loading')} />
  if (isError) return <Navigate to="/" replace />
  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/login?next=${next}`} replace />
  }
  return children
}

/**
 * Pages for signed-out visitors. Once a user exists (e.g. right after login or registration),
 * redirect to `redirectTo`, or to a safe `?next=` target.
 */
export function GuestOnly({ children, redirectTo }: { children: ReactNode; redirectTo?: string }) {
  const { t } = useTranslation()
  const { data: user, isPending } = useCurrentUser()
  const next = new URLSearchParams(useLocation().search).get('next')

  if (isPending) return <LoadingState label={t('common.loading')} />
  if (user) return <Navigate to={redirectTo ?? safeNext(next)} replace />
  return children
}
