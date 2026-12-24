import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { BrandMark } from './BrandMark'

const SLOW_AFTER_MS = 5_000

/** The opening screen. Continues the one in index.html, so both use public/boot.css. */
export function Splash() {
  const { t } = useTranslation()
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SLOW_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <div className="boot" role="status">
      <BrandMark className="boot-mark" />
      <p className="boot-name">{t('app.name')}</p>
      <div className="boot-bar" aria-hidden="true" />
      <p className="boot-note">
        {slow ? t('common.slowStart') : <span className="sr-only">{t('common.loading')}</span>}
      </p>
    </div>
  )
}
