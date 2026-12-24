import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button-variants'
import { useCurrentUser } from '@/features/auth/api'
import { useFarms } from '@/features/farms/api'

/** Onboarding checklist driven by real account data. */
export function WelcomePage() {
  const { t } = useTranslation()
  const { data: user } = useCurrentUser()
  const farms = useFarms()
  if (!user) return null

  const isFarmer = user.roles.includes('farmer')
  const hasFarm = (farms.data?.count ?? 0) > 0

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">
          {t('welcome.title', { name: user.first_name || user.email })}
        </h1>
        <p className="text-muted-foreground mt-1">{t('welcome.intro')}</p>
      </div>
      <ol className="space-y-3">
        <Step done={user.email_verified} title={t('welcome.steps.email.title')}>
          {user.email_verified
            ? t('welcome.steps.email.done')
            : t('welcome.steps.email.todo', { email: user.email })}
        </Step>
        <Step done={user.roles.length > 0} title={t('welcome.steps.roles.title')}>
          {user.roles.length > 0
            ? user.roles.map((r) => t(`roles.${r}.label`)).join(', ')
            : t('welcome.steps.roles.todo')}{' '}
          <Link
            to="/account#roles"
            className="text-primary underline underline-offset-4 hover:decoration-2"
          >
            {t('welcome.steps.roles.action')}
          </Link>
        </Step>
        {isFarmer && (
          <Step done={hasFarm} title={t('welcome.steps.farm.title')}>
            {hasFarm ? (
              <Link
                to="/farms"
                className="text-primary underline underline-offset-4 hover:decoration-2"
              >
                {t('welcome.steps.farm.done')}
              </Link>
            ) : (
              <Link
                to="/farms/new?first=1"
                className={buttonVariants({ size: 'sm', className: 'mt-1' })}
              >
                {t('welcome.steps.farm.action')}
              </Link>
            )}
          </Step>
        )}
      </ol>
      {!isFarmer && <p className="text-muted-foreground text-sm">{t('welcome.nonFarmer')}</p>}
    </div>
  )
}

function Step({ done, title, children }: { done: boolean; title: string; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <li className="bg-card flex items-start gap-3 rounded-lg border p-4 shadow-sm">
      <span
        aria-hidden="true"
        className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${done ? 'bg-success text-success-foreground border-transparent' : ''}`}
      >
        {done ? '✓' : ''}
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          {title}
          <Badge variant={done ? 'success' : 'outline'}>
            {done ? t('welcome.done') : t('welcome.todo')}
          </Badge>
        </p>
        <div className="text-muted-foreground text-sm">{children}</div>
      </div>
    </li>
  )
}
