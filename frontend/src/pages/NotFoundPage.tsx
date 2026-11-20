import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { buttonVariants } from '@/components/ui/button-variants'

export function NotFoundPage() {
  const { t } = useTranslation()
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="text-2xl font-bold">{t('notFound.title')}</h1>
      <p className="text-muted-foreground mt-2">{t('notFound.body')}</p>
      <Link to="/" className={buttonVariants({ className: 'mt-6' })}>
        {t('notFound.home')}
      </Link>
    </div>
  )
}
