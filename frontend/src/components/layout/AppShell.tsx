import { Suspense, useEffect, type ComponentType, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, Outlet, useNavigate } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  AccountIcon,
  ActivityIcon,
  CheckIcon,
  CommunityIcon,
  InquiryIcon,
  MarketIcon,
  MonitorIcon,
  OrderIcon,
  PlotIcon,
  TransportIcon,
} from '@/components/ui/icons'
import { LoadingState } from '@/components/ui/spinner'
import { isTransportCompany, useCurrentUser, useLogout } from '@/features/auth/api'
import { EmailVerificationBanner } from '@/features/auth/EmailVerificationBanner'
import { FarmSwitcher } from '@/features/farms/FarmSwitcher'
import { useNotifications } from '@/features/marketplace/api'
import { useCommunityMe } from '@/features/community/api'
import { useMonitoring } from '@/features/monitoring/api'
import { useTransportNotifications } from '@/features/transport/api'
import { setLastFarmId } from '@/features/farms/lastFarm'
import { rememberLanguage } from '@/i18n'
import { cn } from '@/lib/utils'

import { BrandMark } from './BrandMark'
import { LanguageSwitcher } from './LanguageSwitcher'
import { RouteFocus } from './RouteFocus'

type ShellLinkProps = {
  to: string
  end?: boolean
  icon: ComponentType
  count?: number
  countLabel?: string
  children: ReactNode
}

/** Sidebar link with an optional count of items waiting for the user. */
function ShellLink({ to, end, icon: Icon, count = 0, countLabel, children }: ShellLinkProps) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground flex min-h-10 shrink-0 items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap',
          isActive && 'bg-sidebar-accent text-sidebar-accent-foreground',
        )
      }
    >
      <Icon />
      <span>
        {children}
        {count > 0 && ' '}
        {count > 0 && (
          <span className="bg-warning text-warning-foreground ml-1.5 rounded-full px-1.5 text-xs font-bold">
            {count} <span className="sr-only">{countLabel}</span>
          </span>
        )}
      </span>
    </NavLink>
  )
}

/** Application shell: brand, role-aware navigation (only for features that exist), farm switcher. */
export function AppShell() {
  const { t, i18n } = useTranslation()
  const { data: user } = useCurrentUser()
  const logout = useLogout()
  const isAdmin = Boolean(user?.is_system_admin)
  const isMember = Boolean(user) && !isAdmin
  const isCompany = isTransportCompany(user)
  const hasTransportRole = Boolean(user?.roles.includes('transporter'))
  const notifications = useNotifications(isMember && !isCompany).data
  const unread = notifications?.total ?? 0
  const ordersWaiting = notifications?.orders?.total ?? 0
  const transport = useTransportNotifications(isMember).data
  const transportWaiting = (hasTransportRole ? transport?.requester : transport?.total) ?? 0
  const jobsWaiting = transport?.provider ?? 0
  const openReports = useCommunityMe(Boolean(user)).data?.open_reports ?? 0
  const pendingAccounts = useMonitoring(isAdmin).data?.users.pending ?? 0
  const navigate = useNavigate()
  const preferred = user?.preferred_language
  const initials = user
    ? [user.first_name, user.last_name].map((n) => n.charAt(0)).join('') || user.email.charAt(0)
    : ''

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

  const brand = (
    <Link to="/" className="flex items-center gap-3 rounded-md">
      <BrandMark className="size-10 shrink-0" />
      <span className="flex flex-col leading-tight">
        <span className="font-bold text-white">{t('app.name')}</span>
        <span className="text-sidebar-muted hidden text-xs sm:block">
          {isAdmin
            ? t('system.portal')
            : isCompany
              ? t('transport.company.portal')
              : t('app.tagline')}
        </span>
      </span>
    </Link>
  )

  return (
    <div className={cn('flex min-h-dvh flex-col', user && 'lg:flex-row')}>
      <a
        href="#main"
        className="bg-primary text-primary-foreground sr-only z-50 rounded-md px-3 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        {t('app.skipToContent')}
      </a>

      {user && (
        <div className="bg-sidebar text-sidebar-foreground px-3 py-3 lg:sticky lg:top-0 lg:h-dvh lg:w-[250px] lg:shrink-0 lg:overflow-y-auto lg:px-3.5 lg:py-5 print:hidden [&_:focus-visible]:outline-white">
          <div className="px-2 pb-3 lg:pb-6">{brand}</div>
          <nav aria-label={t('nav.label')}>
            <div className="flex gap-1 overflow-x-auto p-0.5 lg:flex-col lg:overflow-visible">
              {isAdmin ? (
                <>
                  <ShellLink to="/system" end icon={MonitorIcon}>
                    {t('system.nav.dashboard')}
                  </ShellLink>
                  <ShellLink
                    to="/system/registrations"
                    icon={CheckIcon}
                    count={pendingAccounts}
                    countLabel={t('system.nav.waiting')}
                  >
                    {t('system.nav.registrations')}
                  </ShellLink>
                  <ShellLink to="/system/people" icon={CommunityIcon}>
                    {t('system.nav.people')}
                  </ShellLink>
                  <ShellLink to="/system/farms" icon={PlotIcon}>
                    {t('system.nav.farms')}
                  </ShellLink>
                  <ShellLink to="/system/report" icon={ActivityIcon}>
                    {t('system.nav.report')}
                  </ShellLink>
                  <ShellLink
                    to="/community/moderation"
                    icon={InquiryIcon}
                    count={openReports}
                    countLabel={t('community.moderation.openReports')}
                  >
                    {t('system.nav.moderation')}
                  </ShellLink>
                  <ShellLink to="/account" icon={AccountIcon}>
                    {t('nav.account')}
                  </ShellLink>
                </>
              ) : isCompany ? (
                <>
                  <ShellLink to="/transport/dashboard" icon={MonitorIcon}>
                    {t('transport.company.nav.dashboard')}
                  </ShellLink>
                  <ShellLink
                    to="/transport/requests"
                    icon={TransportIcon}
                    count={jobsWaiting}
                    countLabel={t('market.orders.needsAction')}
                  >
                    {t('transport.company.nav.jobs')}
                  </ShellLink>
                  <ShellLink to="/transport/provider" end icon={OrderIcon}>
                    {t('transport.company.nav.profile')}
                  </ShellLink>
                  <ShellLink to="/community" icon={CommunityIcon}>
                    {t('nav.community')}
                  </ShellLink>
                  <ShellLink to="/account" icon={AccountIcon}>
                    {t('nav.account')}
                  </ShellLink>
                </>
              ) : (
                <>
                  <ShellLink to="/farms" icon={PlotIcon}>
                    {t('nav.farms')}
                  </ShellLink>
                  <ShellLink to="/market" end icon={MarketIcon}>
                    {t('nav.market')}
                  </ShellLink>
                  <ShellLink
                    to="/market/inquiries"
                    icon={InquiryIcon}
                    count={unread}
                    countLabel={t('market.inquiries.unread')}
                  >
                    {t('nav.inquiries')}
                  </ShellLink>
                  <ShellLink
                    to="/market/orders"
                    icon={OrderIcon}
                    count={ordersWaiting}
                    countLabel={t('market.orders.needsAction')}
                  >
                    {t('nav.orders')}
                  </ShellLink>
                  <ShellLink
                    to="/transport"
                    end={hasTransportRole}
                    icon={TransportIcon}
                    count={transportWaiting}
                    countLabel={t('market.orders.needsAction')}
                  >
                    {t('nav.transport')}
                  </ShellLink>
                  {hasTransportRole && (
                    <ShellLink
                      to="/transport/dashboard"
                      icon={MonitorIcon}
                      count={jobsWaiting}
                      countLabel={t('market.orders.needsAction')}
                    >
                      {t('transport.company.nav.business')}
                    </ShellLink>
                  )}
                  <ShellLink
                    to="/community"
                    icon={CommunityIcon}
                    count={openReports}
                    countLabel={t('community.moderation.openReports')}
                  >
                    {t('nav.community')}
                  </ShellLink>
                  <ShellLink to="/account" icon={AccountIcon}>
                    {t('nav.account')}
                  </ShellLink>
                </>
              )}
            </div>
          </nav>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className={cn(
            'sticky top-0 z-40 print:hidden',
            user ? 'bg-card border-b' : 'bg-sidebar [&_a:focus-visible]:outline-white',
          )}
        >
          <div className="flex min-h-16 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 sm:px-6 lg:px-[30px]">
            {!user && brand}
            {isMember && !isCompany && <FarmSwitcher />}
            {isCompany && <Badge variant="success">{t('transport.company.portal')}</Badge>}
            {isAdmin && <Badge variant="warning">{t('system.portal')}</Badge>}
            <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-2">
              <LanguageSwitcher />
              {!user && (
                <Link
                  to="/market"
                  className="text-sm font-medium text-white underline underline-offset-4 hover:decoration-2"
                >
                  {t('nav.market')}
                </Link>
              )}
              {!user && (
                <Link
                  to="/login"
                  className="text-sm font-medium text-white underline underline-offset-4 hover:decoration-2"
                >
                  {t('nav.signIn')}
                </Link>
              )}
              {user && (
                <>
                  <span
                    aria-hidden="true"
                    className="bg-accent text-primary hidden size-9 items-center justify-center rounded-full text-sm font-extrabold uppercase sm:flex"
                  >
                    {initials}
                  </span>
                  <span className="text-muted-foreground hidden max-w-48 truncate text-sm md:inline">
                    {[user.first_name, user.last_name].filter(Boolean).join(' ') || user.email}
                  </span>
                  <Button variant="ghost" size="sm" onClick={onLogout} disabled={logout.isPending}>
                    {t('nav.signOut')}
                  </Button>
                </>
              )}
            </div>
          </div>
          {i18n.resolvedLanguage === 'rw' && (
            <p className="bg-secondary text-secondary-foreground px-4 py-2 text-center text-xs">
              {t('language.rwPending')}
            </p>
          )}
        </header>
        <EmailVerificationBanner />

        <RouteFocus />
        <main
          id="main"
          tabIndex={-1}
          className={cn(
            'mx-auto w-full flex-1 px-4 py-6 sm:px-6 lg:px-[30px] lg:pb-14',
            user ? 'max-w-[1500px]' : 'max-w-6xl',
          )}
        >
          <Suspense fallback={<LoadingState label={t('common.loading')} />}>
            <Outlet />
          </Suspense>
        </main>

        <footer className="text-muted-foreground border-t">
          <div className="px-4 py-4 text-xs sm:px-6 lg:px-[30px]">{t('footer.notice')}</div>
        </footer>
      </div>
    </div>
  )
}
