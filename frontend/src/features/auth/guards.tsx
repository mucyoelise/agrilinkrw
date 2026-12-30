import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation, useOutletContext } from 'react-router'

import { LoadingState } from '@/components/ui/loading'
import { wasIdleSignOut } from '@/lib/activity'

import { NotFoundPage } from '@/pages/NotFoundPage'

import { homeFor, portalsOf } from '@/features/portals/portal'
import { useCurrentUser } from './api'
import { afterSignIn, type SeenSession, type SignInState } from './redirect'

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
  // Tells a session that ended on this page from a visitor who opened a link to it.
  const seen = useOutletContext<SeenSession>()
  const endedUser = seen?.page === location.key ? seen.userId : undefined

  if (isPending) return <LoadingState shape="page" label={t('common.loading')} />
  if (isError) return <Navigate to="/" replace />
  if (!user) {
    // After signing out, the next person starts at their own first page.
    if (endedUser !== undefined && !wasIdleSignOut()) return <Navigate to="/login" replace />
    // After an automatic sign-out, the same person can go on where they were.
    const state: SignInState = endedUser === undefined ? null : { endedUser }
    const next = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/login?next=${next}`} state={state} replace />
  }
  if (user.is_system_admin && !allowAdmin) return <Navigate to="/system" replace />
  return children
}

/** Pages of the user portal; accounts without it go to their own portal instead. */
export function UserPortal({ children }: { children: ReactNode }) {
  const { data: user } = useCurrentUser()
  return (
    <RequireAuth>
      {user && !portalsOf(user).includes('user') ? (
        <Navigate to={homeFor(user)} replace />
      ) : (
        children
      )}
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
 * redirect to `redirectTo`, or to a `?next=` target that is safe and meant for them.
 */
export function GuestOnly({ children, redirectTo }: { children: ReactNode; redirectTo?: string }) {
  const { t } = useTranslation()
  const { data: user, isPending } = useCurrentUser()
  const { search, state } = useLocation()
  const next = new URLSearchParams(search).get('next')

  if (isPending) return <LoadingState shape="form" label={t('common.loading')} />
  if (user) {
    const target = redirectTo ?? afterSignIn(next, user, state as SignInState)
    return <Navigate to={target} replace />
  }
  return children
}
