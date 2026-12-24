import { lazy, type ComponentType, type ReactNode } from 'react'
import type { RouteObject } from 'react-router'

import { AppShell } from '@/components/layout/AppShell'
import { AccountPage } from '@/features/account/AccountPage'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import { FarmHome, GuestOnly, RequireAuth, RequireSystemAdmin } from '@/features/auth/guards'
import { LoginPage } from '@/features/auth/LoginPage'
import { RegisterPage } from '@/features/auth/RegisterPage'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { VerifyEmailPage } from '@/features/auth/VerifyEmailPage'
import { CreateFarmPage, EditFarmPage } from '@/features/farms/FarmFormPages'
import { FarmLayout } from '@/features/farms/FarmLayout'
import { FarmsPage } from '@/features/farms/FarmsPage'
import { IndexPage } from '@/pages/IndexPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { RouteErrorPage } from '@/pages/RouteErrorPage'
import { WelcomePage } from '@/pages/WelcomePage'

/** Route-level code splitting: farm workspace sections load on first visit. */
function lazyPage<M extends Record<string, ComponentType>>(load: () => Promise<M>, name: keyof M) {
  return lazy(async () => ({ default: (await load())[name] }))
}

const DashboardPage = lazyPage(() => import('@/features/dashboard/DashboardPage'), 'DashboardPage')
const MonitorPage = lazyPage(() => import('@/features/monitoring/MonitorPage'), 'MonitorPage')
const RegistrationsPage = lazyPage(
  () => import('@/features/monitoring/AccountPages'),
  'RegistrationsPage',
)
const PeoplePage = lazyPage(() => import('@/features/monitoring/AccountPages'), 'PeoplePage')
const AdminFarmsPage = lazyPage(
  () => import('@/features/monitoring/AdminFarmsPage'),
  'AdminFarmsPage',
)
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
const InquiriesPage = lazyPage(() => import('@/features/marketplace/InquiryPages'), 'InquiriesPage')
const InquiryPage = lazyPage(() => import('@/features/marketplace/InquiryPages'), 'InquiryPage')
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
const farmHome = (element: ReactNode) => <FarmHome>{element}</FarmHome>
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
      { path: 'welcome', element: farmHome(<WelcomePage />) },
      { path: 'account', element: shared(<AccountPage />) },
      // Marketplace: browsing is public; selling and inquiries need an account.
      { path: 'market', element: <MarketPage /> },
      { path: 'market/listings/:listingId', element: <ListingPage /> },
      { path: 'market/sellers/:sellerId', element: <SellerPage /> },
      { path: 'market/selling', element: auth(<SellingPage />) },
      { path: 'market/selling/listings/new', element: auth(<ListingFormPage />) },
      { path: 'market/selling/listings/:listingId', element: auth(<ListingFormPage />) },
      { path: 'market/inquiries', element: auth(<InquiriesPage />) },
      { path: 'market/inquiries/:inquiryId', element: auth(<InquiryPage />) },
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
      { path: 'system/people', element: system(<PeoplePage />) },
      { path: 'system/farms', element: system(<AdminFarmsPage />) },
      { path: 'system/report', element: system(<ReportPage />) },
      { path: 'farms', element: farmHome(<FarmsPage />) },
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
