import { Navigate } from 'react-router'

import { useCurrentUser } from '@/features/auth/api'
import { homeFor } from '@/features/portals/portal'

import { HomePage } from './HomePage'

/** Signed-out visitors see the landing page; signed-in people open the portal they last chose. */
export function IndexPage() {
  const { data: user } = useCurrentUser()
  // Visitors don't wait for the account check; returning users see the opening screen (AppShell).
  if (!user) return <HomePage />
  return <Navigate to={homeFor(user)} replace />
}
