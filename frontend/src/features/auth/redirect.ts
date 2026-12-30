import type { CurrentUser } from './api'
import { portalOfPage, portalsOf } from '@/features/portals/portal'

/** Who was last signed in and on which page (location key); AppShell gives it to its pages. */
export type SeenSession = { userId: number; page: string } | null

/** Router state of the sign-in page after an automatic sign-out: whose page `?next=` was. */
export type SignInState = { endedUser?: number } | null

/**
 * Where to go after signing in: the page asked for in `?next=`, or "/" (the account's own start
 * page) if that page was somebody else's or belongs to a portal this account can't open.
 */
export function afterSignIn(next: string | null, user: CurrentUser, state: SignInState): string {
  const target = safeNext(next)
  if (state?.endedUser !== undefined && state.endedUser !== user.id) return '/'
  const { pathname, search } = new URL(target, window.location.origin)
  const portal = portalOfPage(pathname, search)
  // The other portals' pages are public in part, or send people on themselves.
  if ((portal === 'system' || portal === 'coop') && !portalsOf(user).includes(portal)) return '/'
  return target
}

/** Only allow same-site relative redirect targets (prevents open redirects via ?next=). */
export function safeNext(next: string | null | undefined, fallback = '/'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) {
    return fallback
  }
  return next
}
