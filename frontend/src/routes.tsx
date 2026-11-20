import type { ReactNode } from 'react'
import type { RouteObject } from 'react-router'

import { AppShell } from '@/components/layout/AppShell'
import { AccountPage } from '@/features/account/AccountPage'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import { GuestOnly, RequireAuth } from '@/features/auth/guards'
import { LoginPage } from '@/features/auth/LoginPage'
import { RegisterPage } from '@/features/auth/RegisterPage'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { VerifyEmailPage } from '@/features/auth/VerifyEmailPage'
import { FarmDetailPage } from '@/features/farms/FarmDetailPage'
import { CreateFarmPage, EditFarmPage } from '@/features/farms/FarmFormPages'
import { FarmsPage } from '@/features/farms/FarmsPage'
import { IndexPage } from '@/pages/IndexPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { RouteErrorPage } from '@/pages/RouteErrorPage'
import { WelcomePage } from '@/pages/WelcomePage'

const guest = (element: ReactNode, redirectTo?: string) => (
  <GuestOnly redirectTo={redirectTo}>{element}</GuestOnly>
)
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
      { path: 'welcome', element: auth(<WelcomePage />) },
      { path: 'account', element: auth(<AccountPage />) },
      { path: 'farms', element: auth(<FarmsPage />) },
      { path: 'farms/new', element: auth(<CreateFarmPage />) },
      { path: 'farms/:farmId', element: auth(<FarmDetailPage />) },
      { path: 'farms/:farmId/edit', element: auth(<EditFarmPage />) },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]
