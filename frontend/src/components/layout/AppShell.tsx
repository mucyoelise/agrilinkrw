import { Suspense, useEffect, useState, type ComponentType, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Outlet, useLocation, useMatch, useNavigate } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  AccountIcon,
  ActivityIcon,
  BellIcon,
  CheckIcon,
  CommunityIcon,
  CooperativeIcon,
  CropIcon,
  FinanceIcon,
  HelpIcon,
  InquiryIcon,
  LivestockIcon,
  MarketIcon,
  MenuIcon,
  MonitorIcon,
  OrderIcon,
  OverviewIcon,
  PlotIcon,
  PlusIcon,
  SignOutIcon,
  TransportIcon,
} from '@/components/ui/icons'
import { LoadingState } from '@/components/ui/loading'
import { useCurrentUser, useLogout } from '@/features/auth/api'
import { IdleSignOut } from '@/features/auth/IdleSignOut'
import type { SeenSession } from '@/features/auth/redirect'
import { EmailVerificationBanner } from '@/features/auth/EmailVerificationBanner'
import { useFarms } from '@/features/farms/api'
import { managedBy, useMyCooperatives } from '@/features/cooperatives/api'
import { currentArea, inSection, type FarmSection } from '@/features/farms/section'
import { useWaitingItems } from '@/features/portals/notifications'
import { usePortal } from '@/features/portals/portal'
import { PortalMenu } from '@/features/portals/PortalMenu'
import { PortalSwitcher } from '@/features/portals/PortalSwitcher'
import { useCommunityMe } from '@/features/community/api'
import { useNotifications as useMarketNotifications } from '@/features/marketplace/api'
import { useMonitoring } from '@/features/monitoring/api'
import { useTransportNotifications } from '@/features/transport/api'
import { setLastFarmId } from '@/features/farms/lastFarm'
import appI18n, { rememberLanguage } from '@/i18n'
import { isReturningUser, rememberReturningUser } from '@/lib/returningUser'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { cn } from '@/lib/utils'

import { BrandMark } from './BrandMark'
import { LanguageSwitcher } from './LanguageSwitcher'
import { MobileMenu } from './MobileMenu'
import { PageProgress } from './PageProgress'
import { RouteFocus } from './RouteFocus'
import { Splash } from './Splash'

type ShellLinkProps = {
  to: string
  end?: boolean
  /** Overrides URL matching when a link covers pages under other addresses. */
  active?: boolean
  icon: ComponentType
  count?: number
  countLabel?: string
  children: ReactNode
}

/** Sidebar link with an optional count of items waiting for the user. */
function ShellLink({
  to,
  end,
  active,
  icon: Icon,
  count = 0,
  countLabel,
  children,
}: ShellLinkProps) {
  const match = useMatch({ path: to, end: end ?? false })
  const current = active ?? Boolean(match)
  return (
    <Link
      to={to}
      aria-current={current ? 'page' : undefined}
      className={cn(
        'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground relative flex min-h-11 shrink-0 items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap lg:min-h-10',
        current && 'bg-sidebar-accent text-sidebar-accent-foreground',
      )}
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
    </Link>
  )
}

/** Number of waiting items on the bell. */
function CountBubble({ count, label }: { count: number; label: string }) {
  if (count === 0) return null
  return (
    <span className="bg-warning text-warning-foreground absolute top-0.5 right-0.5 min-w-5 rounded-full px-1 text-center text-xs leading-5 font-bold">
      {count > 99 ? '99+' : count} <span className="sr-only">{label}</span>
    </span>
  )
}

/** The bell in the top bar: opens the notifications and counts what is waiting. */
function NotificationBell({ count, className }: { count: number; className: string }) {
  const { t } = useTranslation()
  const current = Boolean(useMatch('/notifications'))
  return (
    <Link
      to="/notifications"
      title={t('nav.notifications')}
      aria-current={current ? 'page' : undefined}
      className={cn(
        'relative flex size-11 shrink-0 items-center justify-center rounded-md',
        className,
      )}
    >
      <BellIcon className="size-6" />
      <span className="sr-only">{t('nav.notifications')}</span>{' '}
      <CountBubble count={count} label={t('nav.waiting')} />
    </Link>
  )
}

/** Application shell: brand, role-aware navigation (only for features that exist), portal switcher. */
export function AppShell() {
  const { t, i18n } = useTranslation()
  const { data: user, isPending: checkingUser } = useCurrentUser()
  const logout = useLogout()
  const isAdmin = Boolean(user?.is_system_admin)
  const { portal, portals } = usePortal()
  const isCompany = portal === 'transport'
  const isCoop = portal === 'coop'
  const isUser = Boolean(user) && !isAdmin && !isCompany && !isCoop
  const managed = managedBy(useMyCooperatives(isCoop).data)
  const waiting = useWaitingItems()
  const companyCounts = useTransportNotifications(isCompany).data
  const jobsWaiting = companyCounts?.provider ?? 0
  // Companies without the user portal also find their own product and transport chats here.
  const ownChats = useMarketNotifications(isCompany && !portals.includes('user')).data
  const companyMessages =
    (companyCounts?.messages?.provider ?? 0) +
    (portals.includes('user')
      ? 0
      : (companyCounts?.messages?.requester ?? 0) + (ownChats?.total ?? 0))
  const farms = useFarms(undefined, isUser).data?.results ?? []
  const { pathname, search, key: locationKey } = useLocation()
  // Tailwind's lg breakpoint: below it, the navigation moves into the menu behind the ☰ button.
  const isDesktop = useMediaQuery('(min-width: 64rem)', true)
  // The page the menu was opened on; going anywhere else closes it.
  const [menuKey, setMenuKey] = useState<string | null>(null)
  if (menuKey !== null && (isDesktop || menuKey !== locationKey)) setMenuKey(null)
  // Kept here, not in the guards: those lose their state while a page's code still loads.
  const [seen, setSeen] = useState<SeenSession>(null)
  if (user && (seen?.userId !== user.id || seen.page !== locationKey)) {
    setSeen({ userId: user.id, page: locationKey })
  }
  // Keep the chosen cooperative while moving through the portal; its requests feed the counter.
  const coopParam = new URLSearchParams(search).get('coop')
  const coopQuery = coopParam ? `?coop=${coopParam}` : ''
  const coop = coopParam ? managed.find((m) => String(m.cooperative_id) === coopParam) : managed[0]
  const area = currentArea(pathname, search, farms)
  const showsSection = (section: FarmSection) =>
    Boolean(user?.roles.includes('farmer')) || farms.some((farm) => inSection(section, farm))
  const onOrders = /^\/market\/orders(\/|$)/.test(pathname)
  const onMarket = /^\/market(\/|$)/.test(pathname) && !onOrders
  const openReports = useCommunityMe(Boolean(user)).data?.open_reports ?? 0
  const totals = useMonitoring(isAdmin).data
  const pendingAccounts =
    (totals?.users.pending ?? 0) +
    (totals?.users.role_requests ?? 0) +
    (totals?.cooperatives?.pending ?? 0)
  const pendingReviews = totals
    ? totals.marketplace.shops.not_reviewed + totals.transport.providers.not_reviewed
    : 0
  const navigate = useNavigate()
  const preferred = user?.preferred_language
  const initials = user
    ? [user.first_name, user.last_name].map((n) => n.charAt(0)).join('') || user.email.charAt(0)
    : ''

  // Apply the signed-in user's saved language when it loads or changes. useTranslation's i18n is a
  // new object after each language change; depending on it would undo a choice not saved yet.
  useEffect(() => {
    if (preferred && preferred !== appI18n.resolvedLanguage) {
      rememberLanguage(preferred)
      void appI18n.changeLanguage(preferred)
    }
  }, [preferred])

  const signedIn = Boolean(user)
  useEffect(() => {
    if (!checkingUser) rememberReturningUser(signedIn)
  }, [checkingUser, signedIn])

  function onLogout() {
    logout.mutate(undefined, {
      onSettled: () => {
        setLastFarmId(null)
        navigate('/login', { replace: true })
      },
    })
  }

  // Returning users go straight to their own menu instead of seeing the visitors' one first.
  if (checkingUser && isReturningUser()) return <Splash />

  const brand = (
    <Link to="/" className="flex w-fit items-center gap-2.5 rounded-md lg:gap-3">
      <BrandMark className="size-9 shrink-0 lg:size-10" />
      <span className="flex flex-col leading-tight">
        <span className="font-bold text-white">{t('app.name')}</span>
        <span className="text-sidebar-muted hidden text-xs sm:block">
          {isAdmin
            ? t('system.portal')
            : isCompany
              ? t('transport.company.portal')
              : isCoop
                ? t('coop.portal.title')
                : t('app.tagline')}
        </span>
      </span>
    </Link>
  )

  const links = !user ? (
    <>
      <ShellLink to="/market" icon={MarketIcon}>
        {t('nav.market')}
      </ShellLink>
      <ShellLink to="/login" icon={AccountIcon}>
        {t('nav.signIn')}
      </ShellLink>
      <ShellLink to="/register" icon={PlusIcon}>
        {t('home.ctaRegister')}
      </ShellLink>
    </>
  ) : isAdmin ? (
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
      <ShellLink
        to="/system/reviews"
        icon={MarketIcon}
        count={pendingReviews}
        countLabel={t('system.nav.waitingReview')}
      >
        {t('system.nav.reviews')}
      </ShellLink>
      <ShellLink to="/system/people" icon={CommunityIcon}>
        {t('system.nav.people')}
      </ShellLink>
      <ShellLink to="/system/cooperatives" icon={CooperativeIcon}>
        {t('system.nav.cooperatives')}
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
        to="/transport/requests?role=provider"
        icon={TransportIcon}
        active={/^\/transport\/requests(\/|$)/.test(pathname)}
        count={jobsWaiting}
        countLabel={t('market.orders.needsAction')}
      >
        {t('transport.company.nav.jobs')}
      </ShellLink>
      <ShellLink
        to="/messages?role=provider"
        icon={InquiryIcon}
        active={/^\/messages(\/|$)/.test(pathname)}
        count={companyMessages}
        countLabel={t('messages.unread')}
      >
        {t('messages.title')}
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
  ) : isCoop ? (
    <>
      <ShellLink to={`/coop${coopQuery}`} icon={OverviewIcon} active={/^\/coop\/?$/.test(pathname)}>
        {t('coop.portal.overview')}
      </ShellLink>
      <ShellLink
        to={`/coop/members${coopQuery}`}
        icon={AccountIcon}
        active={/^\/coop\/members/.test(pathname)}
        count={coop?.pending_requests ?? 0}
        countLabel={t('coop.members.waiting')}
      >
        {t('coop.members.title')}
      </ShellLink>
      <ShellLink
        to={`/coop/centres${coopQuery}`}
        icon={PlotIcon}
        active={/^\/coop\/centres/.test(pathname)}
      >
        {t('coop.centres.title')}
      </ShellLink>
      <ShellLink
        to={`/coop/announcements${coopQuery}`}
        icon={InquiryIcon}
        active={/^\/coop\/announcements/.test(pathname)}
      >
        {t('coop.announcements.title')}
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
      <ShellLink to="/overview" icon={OverviewIcon}>
        {t('nav.overview')}
      </ShellLink>
      {showsSection('crop') && (
        <ShellLink to="/farm-management" icon={CropIcon} active={area === 'crop'}>
          {t('sections.crop.title')}
        </ShellLink>
      )}
      {showsSection('livestock') && (
        <ShellLink to="/livestock" icon={LivestockIcon} active={area === 'livestock'}>
          {t('sections.livestock.title')}
        </ShellLink>
      )}
      <ShellLink to="/finance" icon={FinanceIcon} active={area === 'finance'}>
        {t('finance.all.title')}
      </ShellLink>
      <ShellLink to="/market" icon={MarketIcon} active={onMarket}>
        {t('nav.market')}
      </ShellLink>
      <ShellLink
        to="/messages"
        icon={InquiryIcon}
        count={waiting.messages}
        countLabel={t('messages.unread')}
      >
        {t('messages.title')}
      </ShellLink>
      <ShellLink
        to="/market/orders"
        icon={OrderIcon}
        active={onOrders}
        count={waiting.orders}
        countLabel={t('market.orders.needsAction')}
      >
        {t('nav.orders')}
      </ShellLink>
      <ShellLink
        to="/transport/requests"
        icon={TransportIcon}
        active={/^\/transport(\/|$)/.test(pathname)}
        count={waiting.quotes}
        countLabel={t('market.orders.needsAction')}
      >
        {t('nav.transport')}
      </ShellLink>
      <ShellLink
        to="/community"
        icon={CommunityIcon}
        count={openReports}
        countLabel={t('community.moderation.openReports')}
      >
        {t('nav.community')}
      </ShellLink>
      <ShellLink to="/cooperatives" icon={CooperativeIcon}>
        {t('coop.mine.title')}
      </ShellLink>
      <ShellLink to="/account" icon={AccountIcon}>
        {t('nav.account')}
      </ShellLink>
      <ShellLink to="/help" icon={HelpIcon}>
        {t('nav.help')}
      </ShellLink>
    </>
  )

  const nav = (
    <nav aria-label={t('nav.label')}>
      <div className="flex flex-col gap-1 p-0.5">{links}</div>
    </nav>
  )
  const portalBadge =
    isAdmin || ((isCompany || isCoop) && portals.length === 1) ? (
      <Badge variant={isAdmin ? 'warning' : 'success'}>
        {t(
          isAdmin ? 'system.portal' : isCompany ? 'transport.company.portal' : 'coop.portal.title',
        )}
      </Badge>
    ) : null
  const fullName =
    user && ([user.first_name, user.last_name].filter(Boolean).join(' ') || user.email)

  return (
    <div className={cn('flex min-h-dvh flex-col', user && 'lg:flex-row')}>
      <a
        href="#main"
        className="bg-primary text-primary-foreground sr-only z-50 rounded-md px-3 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        {t('app.skipToContent')}
      </a>

      {user && isDesktop && (
        <div className="bg-sidebar text-sidebar-foreground sticky top-0 h-dvh w-[250px] shrink-0 overflow-y-auto px-3.5 py-5 print:hidden [&_:focus-visible]:outline-white">
          <div className="px-2 pb-6">{brand}</div>
          {nav}
        </div>
      )}

      {menuKey !== null && (
        <MobileMenu
          brand={brand}
          onClose={() => setMenuKey(null)}
          footer={
            <div className="space-y-2">
              <LanguageSwitcher asButtons />
              {user && (
                <Button
                  variant="secondary"
                  className="h-11 w-full"
                  onClick={onLogout}
                  disabled={logout.isPending}
                >
                  <SignOutIcon className="size-5" />
                  {t('nav.signOut')}
                </Button>
              )}
            </div>
          }
        >
          {user ? (
            <>
              <div className="flex items-center gap-3 px-2">
                <span
                  aria-hidden="true"
                  className="bg-accent text-primary flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-extrabold uppercase"
                >
                  {initials}
                </span>
                <span className="min-w-0 text-sm">
                  <span className="block truncate font-bold text-white">{fullName}</span>
                  {fullName !== user.email && (
                    <span className="text-sidebar-muted block truncate text-xs">{user.email}</span>
                  )}
                </span>
              </div>
              {portalBadge && <div className="px-2">{portalBadge}</div>}
              <PortalMenu />
              {nav}
            </>
          ) : (
            nav
          )}
        </MobileMenu>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className={cn(
            'sticky top-0 z-40 print:hidden',
            user && isDesktop ? 'bg-card border-b' : 'bg-sidebar [&_:focus-visible]:outline-white',
          )}
        >
          {isDesktop ? (
            <div className="flex min-h-16 flex-wrap items-center gap-x-2 gap-y-2 px-4 py-2 sm:px-6 lg:px-[30px] xl:gap-x-3">
              {!user && brand}
              <PortalSwitcher />
              {portalBadge}
              <div className="ml-auto flex flex-wrap items-center gap-x-2 gap-y-2 xl:gap-x-3">
                <LanguageSwitcher />
                {user && (
                  <NotificationBell
                    count={waiting.total}
                    className="text-primary hover:bg-accent aria-[current=page]:bg-accent"
                  />
                )}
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
                    <span className="text-muted-foreground hidden max-w-48 truncate text-sm xl:inline">
                      {fullName}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={onLogout}
                      disabled={logout.isPending}
                    >
                      {t('nav.signOut')}
                    </Button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="flex min-h-14 items-center gap-1 px-2 sm:px-4">
              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={menuKey !== null}
                onClick={() => setMenuKey(locationKey)}
                className="hover:bg-sidebar-accent relative flex size-11 shrink-0 items-center justify-center rounded-md text-white"
              >
                <MenuIcon className="size-6" />
                <span className="sr-only">{t('nav.openMenu')}</span>
              </button>
              <div className="min-w-0 flex-1">{brand}</div>
              {user && (
                <NotificationBell
                  count={waiting.total}
                  className="hover:bg-sidebar-accent aria-[current=page]:bg-sidebar-accent text-white"
                />
              )}
              {!user && !checkingUser && (
                <Link
                  to="/login"
                  className="flex min-h-11 shrink-0 items-center rounded-md px-3 text-sm font-bold text-white"
                >
                  {t('nav.signIn')}
                </Link>
              )}
            </div>
          )}
          {i18n.resolvedLanguage === 'rw' && (
            <p className="bg-secondary text-secondary-foreground px-4 py-2 text-center text-xs">
              {t('language.rwPending')}
            </p>
          )}
        </header>
        <EmailVerificationBanner />
        {user?.idle_timeout_seconds && (
          <IdleSignOut key={user.id} timeoutMs={user.idle_timeout_seconds * 1000} />
        )}

        <PageProgress />
        <RouteFocus />
        <main
          id="main"
          tabIndex={-1}
          className={cn(
            'mx-auto w-full flex-1 px-4 py-5 sm:px-6 sm:py-6 lg:px-[30px] lg:pb-14',
            user ? 'max-w-[1500px]' : 'max-w-6xl',
          )}
        >
          <Suspense fallback={<LoadingState shape="page" label={t('common.loading')} />}>
            <Outlet context={seen} />
          </Suspense>
        </main>

        <footer className="text-muted-foreground border-t">
          <div className="px-4 py-4 text-xs sm:px-6 lg:px-[30px]">{t('footer.notice')}</div>
        </footer>
      </div>
    </div>
  )
}
