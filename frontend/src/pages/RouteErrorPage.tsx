import { useTranslation } from 'react-i18next'

export function RouteErrorPage() {
  const { t } = useTranslation()
  return (
    <div role="alert" className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="text-2xl font-bold">{t('error.title')}</h1>
      <p className="text-muted-foreground mt-2">{t('error.body')}</p>
      <a href="/" className="text-primary mt-6 inline-block underline underline-offset-4">
        {t('error.home')}
      </a>
    </div>
  )
}
