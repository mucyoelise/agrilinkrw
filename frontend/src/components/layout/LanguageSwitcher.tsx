import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { Select } from '@/components/ui/select'
import { useCurrentUser, useUpdateProfile } from '@/features/auth/api'
import { rememberLanguage, SUPPORTED_LANGUAGES, type Language } from '@/i18n'
import { cn } from '@/lib/utils'

/** Chooses the interface language: a small dropdown, or side-by-side buttons in the phone menu. */
export function LanguageSwitcher({ asButtons = false }: { asButtons?: boolean }) {
  const { t, i18n } = useTranslation()
  const id = useId()
  const { data: user } = useCurrentUser()
  const update = useUpdateProfile()
  const current = i18n.resolvedLanguage ?? 'en'

  function choose(language: Language) {
    rememberLanguage(language)
    void i18n.changeLanguage(language)
    // Signed-in users keep the preference on their profile (best effort).
    if (user && user.preferred_language !== language) {
      update.mutate({ preferred_language: language })
    }
  }

  // While a choice is being saved the control waits: a late answer would undo a second choice.
  if (asButtons) {
    return (
      <div
        role="group"
        aria-label={t('language.label')}
        className="border-sidebar-border grid grid-cols-2 gap-1 rounded-md border p-1"
      >
        {SUPPORTED_LANGUAGES.map((lang) => (
          <button
            key={lang}
            type="button"
            lang={lang}
            aria-pressed={lang === current}
            disabled={update.isPending}
            onClick={() => choose(lang)}
            className={cn(
              'min-h-11 rounded-sm px-2 text-sm font-bold',
              lang === current ? 'text-sidebar bg-white' : 'hover:bg-sidebar-accent text-white',
            )}
          >
            {t(`language.${lang}`)}
          </button>
        ))}
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="sr-only">
        {t('language.label')}
      </label>
      <Select
        id={id}
        className="h-9 w-auto max-w-28 sm:max-w-none"
        value={current}
        disabled={update.isPending}
        onChange={(event) => choose(event.target.value as Language)}
      >
        {SUPPORTED_LANGUAGES.map((lang) => (
          <option key={lang} value={lang}>
            {t(`language.${lang}`)}
          </option>
        ))}
      </Select>
    </div>
  )
}
