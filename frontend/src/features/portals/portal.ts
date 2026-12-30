import { useEffect } from 'react'
import { useLocation } from 'react-router'

import { useCurrentUser, type CurrentUser } from '@/features/auth/api'
import { getSessionStored, getStored, setSessionStored, setStored } from '@/lib/storage'

export type Portal = 'system' | 'user' | 'transport' | 'coop'

export const PORTAL_HOME: Record<Portal, string> = {
  system: '/system',
  user: '/overview',
  transport: '/transport/dashboard',
  coop: '/coop',
}

/** Translation key of a portal's name; the user portal is named after what the person does. */
export function portalLabelKey(portal: Portal, user: CurrentUser): string {
  if (portal !== 'user') return `portals.${portal}`
  const isFarmer = user.roles.includes('farmer') || !user.roles.some((r) => r !== 'transporter')
  return `portals.${isFarmer ? 'farmer' : 'trader'}`
}

/**
 * Portals this account can open, decided by the API (DEC-63). The role fallback covers an API
 * that is still being updated. This is navigation only: the API authorizes every request.
 */
export function portalsOf(user: CurrentUser): Portal[] {
  if (user.portals) return user.portals
  if (user.is_system_admin) return ['system']
  const transports = user.roles.includes('transporter')
  const portals: Portal[] = []
  if (!transports || user.roles.length > 1) portals.push('user')
  if (transports) portals.push('transport')
  return portals
}

/** The portal a page belongs to; null for pages that several portals share. */
export function portalOfPage(pathname: string, search = ''): Portal | null {
  if (/^\/system(\/|$)/.test(pathname)) return 'system'
  if (/^\/coop(\/|$)/.test(pathname)) return 'coop'
  if (/^\/transport\/(dashboard|provider)\/?$/.test(pathname)) return 'transport'
  const asProvider = new URLSearchParams(search).get('role') === 'provider'
  if (/^\/transport\/requests\/?$/.test(pathname)) return asProvider ? 'transport' : null
  // Companies and their customers share the messages page; companies' links carry the role.
  if (asProvider && /^\/messages(\/|$)/.test(pathname)) return 'transport'
  const userPage =
    /^\/(overview|farm-management|livestock|farms|finance|market|messages|cooperatives|welcome)(\/|$)/
  return userPage.test(pathname) ? 'user' : null
}

// Keyed by account, so people sharing a device keep their own choice.
const storageKey = (userId: number) => `agrilink.portal.${userId}`

/** Remembered values count only while the account still has that portal. */
const known = (user: CurrentUser, value: string | null): Portal | null =>
  portalsOf(user).find((portal) => portal === value) ?? null

/** The portal the person last picked in the switcher. */
const chosenPortal = (user: CurrentUser) => known(user, getStored(storageKey(user.id)))
/** The portal last shown in this tab: keeps the menu steady on pages that portals share. */
const shownPortal = (user: CurrentUser) => known(user, getSessionStored(storageKey(user.id)))

/** Where sign-in and "/" lead: the portal the person last chose, or their first one. */
export function homeFor(user: CurrentUser): string {
  return PORTAL_HOME[chosenPortal(user) ?? portalsOf(user)[0] ?? 'user']
}

export function usePortal() {
  const { data: user } = useCurrentUser()
  const { pathname, search } = useLocation()
  const portals = user ? portalsOf(user) : []
  const portal = user
    ? (known(user, portalOfPage(pathname, search)) ??
      shownPortal(user) ??
      chosenPortal(user) ??
      portals[0] ??
      null)
    : null
  const userId = user?.id

  useEffect(() => {
    if (userId !== undefined && portal) setSessionStored(storageKey(userId), portal)
  }, [userId, portal])

  function choose(next: Portal) {
    if (user) setStored(storageKey(user.id), next)
  }
  return { portal, portals, choose }
}
