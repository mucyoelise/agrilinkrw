import { useTranslation } from 'react-i18next'
import { Link, Outlet } from 'react-router'

import { BrandMark } from './BrandMark'
import { LanguageSwitcher } from './LanguageSwitcher'

/**
 * Application shell. Role-aware navigation and the farm switcher are added in later phases,
 * once the features they link to exist (no decorative placeholder links).
 */
export function AppShell() {
  const { t, i18n } = useTranslation()

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="bg-primary text-primary-foreground sr-only z-50 rounded-md px-3 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        {t('app.skipToContent')}
      </a>

      <header className="bg-card/80 sticky top-0 z-40 border-b backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
          <Link to="/" className="flex items-center gap-3 rounded-md">
            <BrandMark className="size-9 shrink-0" />
            <span className="flex flex-col leading-tight">
              <span className="font-semibold">{t('app.name')}</span>
              <span className="text-muted-foreground hidden text-xs sm:block">
                {t('app.tagline')}
              </span>
            </span>
          </Link>
          <LanguageSwitcher />
        </div>
        {i18n.resolvedLanguage === 'rw' && (
          <p className="bg-secondary text-secondary-foreground px-4 py-2 text-center text-xs">
            {t('language.rwPending')}
          </p>
        )}
      </header>

      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <Outlet />
      </main>

      <footer className="text-muted-foreground border-t">
        <div className="mx-auto max-w-6xl px-4 py-4 text-xs">{t('footer.notice')}</div>
      </footer>
    </div>
  )
}
