import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

const TOPICS = [
  { key: 'crop', to: '/farm-management' },
  { key: 'livestock', to: '/livestock' },
  { key: 'finance', to: '/finance' },
  { key: 'selling', to: '/market/selling' },
  { key: 'transport', to: '/transport' },
  { key: 'community', to: '/community' },
  { key: 'cooperatives', to: '/cooperatives' },
  { key: 'account', to: '/account' },
] as const

/** Short answers that point to the right page. */
export function HelpPage() {
  const { t } = useTranslation()
  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{t('help.title')}</h1>
        <p className="text-muted-foreground text-sm">{t('help.description')}</p>
      </div>
      <ul className="bg-card divide-y rounded-lg border shadow-sm">
        {TOPICS.map(({ key, to }) => (
          <li key={key} className="space-y-1 p-4 text-sm">
            <h2 className="text-base font-bold">{t(`help.topics.${key}.title`)}</h2>
            <p>{t(`help.topics.${key}.body`)}</p>
            <Link
              to={to}
              className="text-primary font-medium underline underline-offset-4 hover:decoration-2"
            >
              {t(`help.topics.${key}.link`)}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
