import { Suspense, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, Outlet, useNavigate } from 'react-router'

import { Button } from '@/components/ui/button'
import { LoadingState } from '@/components/ui/spinner'
import { useCurrentUser, useLogout } from '@/features/auth/api'
import { EmailVerificationBanner } from '@/features/auth/EmailVerificationBanner'
import { FarmSwitcher } from '@/features/farms/FarmSwitcher'
import { useNotifications } from '@/features/marketplace/api'
import { useCommunityMe } from '@/features/community/api'
import { useTransportNotifications } from '@/features/transport/api'
import { setLastFarmId } from '@/features/farms/lastFarm'
import { rememberLanguage } from '@/i18n'
import { cn } from '@/lib/utils'

import { BrandMark } from './BrandMark'
import { LanguageSwitcher } from './LanguageSwitcher'
import { RouteFocus } from './RouteFocus'

const navClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'rounded-md px-3 py-2 text-sm font-medium hover:bg-accent',
    isActive && 'bg-accent text-accent-foreground',
  )

/** Application shell: brand, role-aware navigation (only for features that exist), farm switcher. */
export function AppShell() {
  const { t, i18n } = useTranslation()
  const { data: user } = useCurrentUser()
  const logout = useLogout()
  const notifications = useNotifications(Boolean(user)).data
  const unread = notifications?.total ?? 0
  const ordersWaiting = notifications?.orders?.total ?? 0
  const transportWaiting = useTransportNotifications(Boolean(user)).data?.total ?? 0
  const openReports = useCommunityMe(Boolean(user)).data?.open_reports ?? 0
  const navigate = useNavigate()
  const preferred = user?.preferred_language

  // Apply the signed-in user's saved language preference.
  useEffect(() => {
    if (preferred && preferred !== i18n.resolvedLanguage) {
      rememberLanguage(preferred)
      void i18n.changeLanguage(preferred)
    }
  }, [preferred, i18n])

  function onLogout() {
    logout.mutate(undefined, {
      onSettled: () => {
        setLastFarmId(null)
        navigate('/login', { replace: true })
      },
    })
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="bg-primary text-primary-foreground sr-only z-50 rounded-md px-3 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        {t('app.skipToContent')}
      </a>

      <header className="bg-card/90 sticky top-0 z-40 border-b backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <Link to="/" className="mr-auto flex items-center gap-3 rounded-md">
            <BrandMark className="size-9 shrink-0" />
            <span className="flex flex-col leading-tight">
              <span className="font-semibold">{t('app.name')}</span>
              <span className="text-muted-foreground hidden text-xs sm:block">
                {t('app.tagline')}
              </span>
            </span>
          </Link>
          {user && <FarmSwitcher />}
          <LanguageSwitcher />
          {!user && (
            <Link
              to="/market"
              className="text-sm font-medium underline underline-offset-4 hover:decoration-2"
            >
              {t('nav.market')}
            </Link>
          )}
          {!user && (
            <Link
              to="/login"
              className="text-primary text-sm font-medium underline underline-offset-4 hover:decoration-2"
            >
              {t('nav.signIn')}
            </Link>
          )}
        </div>
        {user && (
          <nav aria-label={t('nav.label')} className="border-t">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-1 px-2 py-1 sm:px-4">
              <NavLink to="/farms" className={navClass}>
                {t('nav.farms')}
              </NavLink>
              <NavLink to="/market" end className={navClass}>
                {t('nav.market')}
              </NavLink>
              <NavLink to="/market/inquiries" className={navClass}>
                {t('nav.inquiries')}
                {unread > 0 && ' '}
                {unread > 0 && (
                  <span className="bg-primary text-primary-foreground ml-1.5 rounded-full px-1.5 text-xs">
                    {unread} <span className="sr-only">{t('market.inquiries.unread')}</span>
                  </span>
                )}
              </NavLink>
              <NavLink to="/market/orders" className={navClass}>
                {t('nav.orders')}
                {ordersWaiting > 0 && ' '}
                {ordersWaiting > 0 && (
                  <span className="bg-primary text-primary-foreground ml-1.5 rounded-full px-1.5 text-xs">
                    {ordersWaiting}{' '}
                    <span className="sr-only">{t('market.orders.needsAction')}</span>
                  </span>
                )}
              </NavLink>
              <NavLink to="/transport" className={navClass}>
                {t('nav.transport')}
                {transportWaiting > 0 && ' '}
                {transportWaiting > 0 && (
                  <span className="bg-primary text-primary-foreground ml-1.5 rounded-full px-1.5 text-xs">
                    {transportWaiting}{' '}
                    <span className="sr-only">{t('market.orders.needsAction')}</span>
                  </span>
                )}
              </NavLink>
              <NavLink to="/community" className={navClass}>
                {t('nav.community')}
                {openReports > 0 && ' '}
                {openReports > 0 && (
                  <span className="bg-primary text-primary-foreground ml-1.5 rounded-full px-1.5 text-xs">
                    {openReports}{' '}
                    <span className="sr-only">{t('community.moderation.openReports')}</span>
                  </span>
                )}
              </NavLink>
              <NavLink to="/account" className={navClass}>
                {t('nav.account')}
              </NavLink>
              <span className="text-muted-foreground ml-auto hidden truncate text-sm md:inline">
                {[user.first_name, user.last_name].filter(Boolean).join(' ') || user.email}
              </span>
              <Button variant="ghost" size="sm" onClick={onLogout} disabled={logout.isPending}>
                {t('nav.signOut')}
              </Button>
            </div>
          </nav>
        )}
        {i18n.resolvedLanguage === 'rw' && (
          <p className="bg-secondary text-secondary-foreground px-4 py-2 text-center text-xs">
            {t('language.rwPending')}
          </p>
        )}
      </header>
      <EmailVerificationBanner />

      <RouteFocus />
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <Suspense fallback={<LoadingState label={t('common.loading')} />}>
          <Outlet />
        </Suspense>
      </main>

      <footer className="text-muted-foreground border-t">
        <div className="mx-auto max-w-6xl px-4 py-4 text-xs">{t('footer.notice')}</div>
      </footer>
    </div>
  )
}
