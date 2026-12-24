import { lazy, type ComponentType, type ReactNode } from 'react'
import type { RouteObject } from 'react-router'

import { AppShell } from '@/components/layout/AppShell'
import { AccountPage } from '@/features/account/AccountPage'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import { GuestOnly, RequireAuth, RequireSystemAdmin, UserPortal } from '@/features/auth/guards'
import { LoginPage } from '@/features/auth/LoginPage'
import { RegisterPage } from '@/features/auth/RegisterPage'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { VerifyEmailPage } from '@/features/auth/VerifyEmailPage'
import { CreateFarmPage, EditFarmPage } from '@/features/farms/FarmFormPages'
import { FarmLayout } from '@/features/farms/FarmLayout'
import { CropFarmsPage, FarmsPage, LivestockFarmsPage } from '@/features/farms/FarmsPage'
import { HelpPage } from '@/pages/HelpPage'
import { IndexPage } from '@/pages/IndexPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { RouteErrorPage } from '@/pages/RouteErrorPage'
import { WelcomePage } from '@/pages/WelcomePage'
import { trackPageLoad } from '@/lib/pageLoading'

/** Route-level code splitting: farm workspace sections load on first visit. */
function lazyPage<M extends Record<string, ComponentType>>(load: () => Promise<M>, name: keyof M) {
  return lazy(async () => ({ default: (await trackPageLoad(load))[name] }))
}

const DashboardPage = lazyPage(() => import('@/features/dashboard/DashboardPage'), 'DashboardPage')
const OverviewPage = lazyPage(() => import('@/features/portals/OverviewPage'), 'OverviewPage')
const NotificationsPage = lazyPage(
  () => import('@/features/portals/NotificationsPage'),
  'NotificationsPage',
)
const MyFinancePage = lazyPage(() => import('@/features/finance/MyFinancePage'), 'MyFinancePage')
const CarePage = lazyPage(() => import('@/features/livestock/CarePage'), 'CarePage')
const MyCooperativesPage = lazyPage(
  () => import('@/features/cooperatives/MyCooperativesPage'),
  'MyCooperativesPage',
)
const CooperativePage = lazyPage(
  () => import('@/features/cooperatives/CooperativePage'),
  'CooperativePage',
)
const ApplyPage = lazyPage(() => import('@/features/cooperatives/ApplyPage'), 'ApplyPage')
const CoopLayout = lazyPage(() => import('@/features/cooperatives/CoopLayout'), 'CoopLayout')
const CoopOverviewPage = lazyPage(
  () => import('@/features/cooperatives/CoopOverviewPage'),
  'CoopOverviewPage',
)
const CoopMembersPage = lazyPage(
  () => import('@/features/cooperatives/CoopMembersPage'),
  'CoopMembersPage',
)
const CoopCentresPage = lazyPage(
  () => import('@/features/cooperatives/CoopRecordPages'),
  'CoopCentresPage',
)
const CoopAnnouncementsPage = lazyPage(
  () => import('@/features/cooperatives/CoopRecordPages'),
  'CoopAnnouncementsPage',
)
const MonitorPage = lazyPage(() => import('@/features/monitoring/MonitorPage'), 'MonitorPage')
const RegistrationsPage = lazyPage(
  () => import('@/features/monitoring/AccountPages'),
  'RegistrationsPage',
)
const PeoplePage = lazyPage(() => import('@/features/monitoring/AccountPages'), 'PeoplePage')
const AdminCooperativesPage = lazyPage(
  () => import('@/features/monitoring/AdminCooperativesPage'),
  'AdminCooperativesPage',
)
const AdminFarmsPage = lazyPage(
  () => import('@/features/monitoring/AdminFarmsPage'),
  'AdminFarmsPage',
)
const ReviewsPage = lazyPage(() => import('@/features/monitoring/ReviewsPage'), 'ReviewsPage')
const ReportPage = lazyPage(() => import('@/features/monitoring/ReportPage'), 'ReportPage')
const PlotsPage = lazyPage(() => import('@/features/plots/PlotsPage'), 'PlotsPage')
const PlotFormPage = lazyPage(() => import('@/features/plots/PlotFormPage'), 'PlotFormPage')
const ActivitiesPage = lazyPage(
  () => import('@/features/activities/ActivitiesPage'),
  'ActivitiesPage',
)
const ActivityFormPage = lazyPage(
  () => import('@/features/activities/ActivityFormPage'),
  'ActivityFormPage',
)
const FinancePage = lazyPage(() => import('@/features/finance/FinancePage'), 'FinancePage')
const TransactionFormPage = lazyPage(
  () => import('@/features/finance/TransactionFormPage'),
  'TransactionFormPage',
)
const CyclesPage = lazyPage(() => import('@/features/crops/CyclesPage'), 'CyclesPage')
const CycleFormPage = lazyPage(() => import('@/features/crops/CycleFormPage'), 'CycleFormPage')
const CycleDetailPage = lazyPage(
  () => import('@/features/crops/CycleDetailPage'),
  'CycleDetailPage',
)
const CropTypesPage = lazyPage(() => import('@/features/crops/CropTypesPage'), 'CropTypesPage')
const CropSummaryPage = lazyPage(
  () => import('@/features/crops/CropSummaryPage'),
  'CropSummaryPage',
)
const LivestockPage = lazyPage(() => import('@/features/livestock/LivestockPage'), 'LivestockPage')
const AnimalFormPage = lazyPage(() => import('@/features/livestock/AnimalPages'), 'AnimalFormPage')
const AnimalDetailPage = lazyPage(
  () => import('@/features/livestock/AnimalPages'),
  'AnimalDetailPage',
)
const BatchFormPage = lazyPage(() => import('@/features/livestock/BatchPages'), 'BatchFormPage')
const BatchDetailPage = lazyPage(() => import('@/features/livestock/BatchPages'), 'BatchDetailPage')
const FarmSettingsPage = lazyPage(
  () => import('@/features/farms/FarmSettingsPage'),
  'FarmSettingsPage',
)

const MarketPage = lazyPage(() => import('@/features/marketplace/MarketPage'), 'MarketPage')
const ListingPage = lazyPage(() => import('@/features/marketplace/ListingPage'), 'ListingPage')
const SellerPage = lazyPage(() => import('@/features/marketplace/SellerPage'), 'SellerPage')
const SellingPage = lazyPage(() => import('@/features/marketplace/SellingPage'), 'SellingPage')
const ListingFormPage = lazyPage(
  () => import('@/features/marketplace/ListingFormPage'),
  'ListingFormPage',
)
const MessagesPage = lazyPage(() => import('@/features/messages/MessagesPage'), 'MessagesPage')
const OldInquiryRedirect = lazyPage(
  () => import('@/features/messages/OldInquiryRedirect'),
  'OldInquiryRedirect',
)
const OrdersPage = lazyPage(() => import('@/features/marketplace/OrderPages'), 'OrdersPage')
const OrderPage = lazyPage(() => import('@/features/marketplace/OrderPages'), 'OrderPage')
const TransportPage = lazyPage(() => import('@/features/transport/DirectoryPages'), 'TransportPage')
const TransportProviderPage = lazyPage(
  () => import('@/features/transport/DirectoryPages'),
  'ProviderPage',
)
const TransportDashboardPage = lazyPage(
  () => import('@/features/transport/TransportDashboardPage'),
  'TransportDashboardPage',
)
const ProviderProfilePage = lazyPage(
  () => import('@/features/transport/ProviderProfilePage'),
  'ProviderProfilePage',
)
const TransportRequestsPage = lazyPage(
  () => import('@/features/transport/RequestPages'),
  'TransportRequestsPage',
)
const CommunityPage = lazyPage(() => import('@/features/community/CommunityPages'), 'CommunityPage')
const ArticlePage = lazyPage(() => import('@/features/community/CommunityPages'), 'ArticlePage')
const QuestionPage = lazyPage(() => import('@/features/community/CommunityPages'), 'QuestionPage')
const AskPage = lazyPage(() => import('@/features/community/CommunityPages'), 'AskPage')
const MyArticlesPage = lazyPage(
  () => import('@/features/community/ExpertModerationPages'),
  'MyArticlesPage',
)
const ArticleFormPage = lazyPage(
  () => import('@/features/community/ExpertModerationPages'),
  'ArticleFormPage',
)
const ModerationPage = lazyPage(
  () => import('@/features/community/ExpertModerationPages'),
  'ModerationPage',
)
const TransportRequestPage = lazyPage(
  () => import('@/features/transport/RequestPages'),
  'TransportRequestPage',
)

const guest = (element: ReactNode, redirectTo?: string) => (
  <GuestOnly redirectTo={redirectTo}>{element}</GuestOnly>
)
/** Signed-in pages that system administrators use too. */
const shared = (element: ReactNode) => <RequireAuth allowAdmin>{element}</RequireAuth>
const system = (element: ReactNode) => <RequireSystemAdmin>{element}</RequireSystemAdmin>
const userPortal = (element: ReactNode) => <UserPortal>{element}</UserPortal>
const auth = (element: ReactNode) => <RequireAuth>{element}</RequireAuth>

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <AppShell />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <IndexPage /> },
      { path: 'login', element: guest(<LoginPage />) },
      { path: 'register', element: guest(<RegisterPage />, '/welcome') },
      { path: 'forgot-password', element: guest(<ForgotPasswordPage />) },
      { path: 'reset-password', element: <ResetPasswordPage /> },
      { path: 'verify-email', element: <VerifyEmailPage /> },
      { path: 'welcome', element: userPortal(<WelcomePage />) },
      { path: 'account', element: shared(<AccountPage />) },
      // Marketplace: browsing is public; selling and messages need an account.
      { path: 'market', element: <MarketPage /> },
      { path: 'market/listings/:listingId', element: <ListingPage /> },
      { path: 'market/sellers/:sellerId', element: <SellerPage /> },
      { path: 'market/selling', element: auth(<SellingPage />) },
      { path: 'market/selling/listings/new', element: auth(<ListingFormPage />) },
      { path: 'market/selling/listings/:listingId', element: auth(<ListingFormPage />) },
      { path: 'market/inquiries', element: auth(<OldInquiryRedirect />) },
      { path: 'market/inquiries/:inquiryId', element: auth(<OldInquiryRedirect />) },
      { path: 'messages', element: auth(<MessagesPage />) },
      { path: 'messages/new/:listingId', element: auth(<MessagesPage />) },
      { path: 'messages/:inquiryId', element: auth(<MessagesPage />) },
      { path: 'messages/transport/new/:providerId', element: auth(<MessagesPage />) },
      { path: 'messages/transport/:chatId', element: auth(<MessagesPage />) },
      { path: 'market/orders', element: auth(<OrdersPage />) },
      { path: 'market/orders/:orderId', element: auth(<OrderPage />) },
      { path: 'transport', element: <TransportPage /> },
      { path: 'transport/providers/:providerId', element: <TransportProviderPage /> },
      { path: 'transport/dashboard', element: auth(<TransportDashboardPage />) },
      { path: 'transport/provider', element: auth(<ProviderProfilePage />) },
      { path: 'transport/requests', element: auth(<TransportRequestsPage />) },
      { path: 'transport/requests/:requestId', element: auth(<TransportRequestPage />) },
      { path: 'community', element: <CommunityPage /> },
      { path: 'community/articles/:articleId', element: <ArticlePage /> },
      { path: 'community/questions/:questionId', element: <QuestionPage /> },
      { path: 'community/ask', element: auth(<AskPage />) },
      { path: 'community/my-articles', element: auth(<MyArticlesPage />) },
      { path: 'community/my-articles/new', element: auth(<ArticleFormPage />) },
      { path: 'community/my-articles/:articleId', element: auth(<ArticleFormPage />) },
      { path: 'community/moderation', element: shared(<ModerationPage />) },
      { path: 'system', element: system(<MonitorPage />) },
      { path: 'system/registrations', element: system(<RegistrationsPage />) },
      { path: 'system/reviews', element: system(<ReviewsPage />) },
      { path: 'system/people', element: system(<PeoplePage />) },
      { path: 'system/cooperatives', element: system(<AdminCooperativesPage />) },
      { path: 'system/farms', element: system(<AdminFarmsPage />) },
      { path: 'system/report', element: system(<ReportPage />) },
      { path: 'overview', element: userPortal(<OverviewPage />) },
      { path: 'farm-management', element: userPortal(<CropFarmsPage />) },
      { path: 'livestock', element: userPortal(<LivestockFarmsPage />) },
      { path: 'finance', element: userPortal(<MyFinancePage />) },
      { path: 'cooperatives', element: userPortal(<MyCooperativesPage />) },
      { path: 'cooperatives/new', element: userPortal(<ApplyPage />) },
      { path: 'cooperatives/:cooperativeId', element: userPortal(<CooperativePage />) },
      {
        path: 'coop',
        element: auth(<CoopLayout />),
        children: [
          { index: true, element: <CoopOverviewPage /> },
          { path: 'members', element: <CoopMembersPage /> },
          { path: 'centres', element: <CoopCentresPage /> },
          { path: 'announcements', element: <CoopAnnouncementsPage /> },
        ],
      },
      { path: 'notifications', element: userPortal(<NotificationsPage />) },
      { path: 'help', element: userPortal(<HelpPage />) },
      { path: 'farms', element: userPortal(<FarmsPage />) },
      { path: 'farms/new', element: auth(<CreateFarmPage />) },
      {
        path: 'farms/:farmId',
        element: auth(<FarmLayout />),
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'plots', element: <PlotsPage /> },
          { path: 'plots/new', element: <PlotFormPage /> },
          { path: 'plots/:plotId/edit', element: <PlotFormPage /> },
          { path: 'crops', element: <CyclesPage /> },
          { path: 'crops/new', element: <CycleFormPage /> },
          { path: 'crops/types', element: <CropTypesPage /> },
          { path: 'crops/summary', element: <CropSummaryPage /> },
          { path: 'crops/:cycleId', element: <CycleDetailPage /> },
          { path: 'crops/:cycleId/edit', element: <CycleFormPage /> },
          { path: 'livestock', element: <LivestockPage /> },
          { path: 'livestock/care', element: <CarePage /> },
          { path: 'livestock/animals/new', element: <AnimalFormPage /> },
          { path: 'livestock/animals/:animalId', element: <AnimalDetailPage /> },
          { path: 'livestock/animals/:animalId/edit', element: <AnimalFormPage /> },
          { path: 'livestock/batches/new', element: <BatchFormPage /> },
          { path: 'livestock/batches/:batchId', element: <BatchDetailPage /> },
          { path: 'livestock/batches/:batchId/edit', element: <BatchFormPage /> },
          { path: 'activities', element: <ActivitiesPage /> },
          { path: 'activities/new', element: <ActivityFormPage /> },
          { path: 'activities/:activityId/edit', element: <ActivityFormPage /> },
          { path: 'finance', element: <FinancePage /> },
          { path: 'finance/new', element: <TransactionFormPage /> },
          { path: 'finance/:transactionId/edit', element: <TransactionFormPage /> },
          { path: 'settings', element: <FarmSettingsPage /> },
          { path: 'edit', element: <EditFarmPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]
