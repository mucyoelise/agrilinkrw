import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation } from 'react-router'

import { LoadingState } from '@/components/ui/spinner'

import { NotFoundPage } from '@/pages/NotFoundPage'

import { isTransportCompany, useCurrentUser } from './api'
import { safeNext } from './redirect'

/**
 * Signed-in pages. System administrators have their own portal, so farmer, buyer and seller pages
 * send them there unless the page is shared (`allowAdmin`).
 */
export function RequireAuth({
  children,
  allowAdmin = false,
}: {
  children: ReactNode
  allowAdmin?: boolean
}) {
  const { t } = useTranslation()
  const location = useLocation()
  const { data: user, isPending, isError } = useCurrentUser()

  if (isPending) return <LoadingState label={t('common.loading')} />
  if (isError) return <Navigate to="/" replace />
  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/login?next=${next}`} replace />
  }
  if (user.is_system_admin && !allowAdmin) return <Navigate to="/system" replace />
  return children
}

/** Farm start pages: transport companies go to their own dashboard instead. */
export function FarmHome({ children }: { children: ReactNode }) {
  const { data: user } = useCurrentUser()
  return (
    <RequireAuth>
      {isTransportCompany(user) ? <Navigate to="/transport/dashboard" replace /> : children}
    </RequireAuth>
  )
}

/** Admin portal pages; everyone else sees "page not found". The API enforces access. */
export function RequireSystemAdmin({ children }: { children: ReactNode }) {
  const { data: user } = useCurrentUser()
  return <RequireAuth allowAdmin>{user?.is_system_admin ? children : <NotFoundPage />}</RequireAuth>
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
