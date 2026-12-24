import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { Select } from '@/components/ui/input'
import { useCurrentUser, useUpdateProfile } from '@/features/auth/api'
import { rememberLanguage, SUPPORTED_LANGUAGES, type Language } from '@/i18n'

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation()
  const id = useId()
  const { data: user } = useCurrentUser()
  const update = useUpdateProfile()

  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="sr-only">
        {t('language.label')}
      </label>
      <Select
        id={id}
        className="h-9 w-auto max-w-28 sm:max-w-none"
        value={i18n.resolvedLanguage ?? 'en'}
        onChange={(event) => {
          const language = event.target.value as Language
          rememberLanguage(language)
          void i18n.changeLanguage(language)
          // Signed-in users keep the preference on their profile (best effort).
          if (user && user.preferred_language !== language) {
            update.mutate({ preferred_language: language })
          }
        }}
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
