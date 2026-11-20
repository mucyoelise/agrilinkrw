import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { rememberLanguage, SUPPORTED_LANGUAGES, type Language } from '@/i18n'

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation()
  const id = useId()

  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="sr-only">
        {t('language.label')}
      </label>
      <select
        id={id}
        value={i18n.resolvedLanguage ?? 'en'}
        onChange={(event) => {
          const language = event.target.value as Language
          rememberLanguage(language)
          void i18n.changeLanguage(language)
        }}
        className="bg-card h-9 rounded-md border px-2 text-sm"
      >
        {SUPPORTED_LANGUAGES.map((lang) => (
          <option key={lang} value={lang}>
            {t(`language.${lang}`)}
          </option>
        ))}
      </select>
    </div>
  )
}
