import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button-variants'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { HealthStatusCard } from '@/features/system/HealthStatusCard'
import { CURRENCY, DISPLAY_TIME_ZONE, formatRWF } from '@/lib/format'

const PLANNED_MODULES = ['commerce', 'logistics', 'community', 'cooperatives'] as const

export function HomePage() {
  const { t, i18n } = useTranslation()

  return (
    <div className="space-y-8">
      <section className="from-banner-from to-banner-to rounded-xl bg-linear-110 p-6 text-white shadow-sm sm:p-10">
        <h1 className="max-w-2xl text-3xl font-bold tracking-tight text-balance sm:text-4xl">
          {t('home.title')}
        </h1>
        <p className="text-banner-foreground mt-3 max-w-2xl text-base sm:text-lg">
          {t('home.intro')}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/register" className={buttonVariants({ size: 'lg', variant: 'secondary' })}>
            {t('home.ctaRegister')}
          </Link>
          <Link to="/login" className={buttonVariants({ size: 'lg', variant: 'outline' })}>
            {t('home.ctaLogin')}
          </Link>
          <Link to="/market" className={buttonVariants({ size: 'lg', variant: 'outline' })}>
            {t('home.ctaMarket')}
          </Link>
        </div>
        <p className="mt-6 max-w-2xl rounded-md border border-white/25 px-4 py-3 text-sm">
          {t('home.foundationNotice')}
        </p>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <HealthStatusCard />

        <Card aria-labelledby="conventions-title">
          <CardHeader>
            <CardTitle id="conventions-title">{t('home.conventionsTitle')}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
              <dt className="text-muted-foreground">{t('home.currency')}</dt>
              <dd>{CURRENCY}</dd>
              <dt className="text-muted-foreground">{t('home.timezone')}</dt>
              <dd>{DISPLAY_TIME_ZONE}</dd>
              <dt className="text-muted-foreground">{t('home.currencyExample')}</dt>
              <dd>{formatRWF('150000', i18n.resolvedLanguage)}</dd>
            </dl>
          </CardContent>
        </Card>
      </div>

      <section aria-labelledby="planned-title" className="space-y-3">
        <h2 id="planned-title" className="text-lg font-bold">
          {t('home.plannedTitle')}
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PLANNED_MODULES.map((key) => (
            <li
              key={key}
              className="bg-card flex items-center justify-between gap-2 rounded-lg border px-4 py-3 text-sm shadow-sm"
            >
              <span>{t(`home.planned.${key}`)}</span>
              <Badge variant="outline">{t('home.plannedBadge')}</Badge>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
