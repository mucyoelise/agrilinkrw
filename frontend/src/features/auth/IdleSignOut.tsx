import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Alert } from '@/components/ui/alert'
import { setLastFarmId } from '@/features/farms/lastFarm'
import { idleMs, markActive } from '@/lib/activity'
import { api, isApiError } from '@/lib/api'

import { useIdleSignOut } from './api'

const CHECK_MS = 5_000
const WARNING_MS = 60_000
/** While someone only types or reads, tell the server now and then that they are still there. */
const REPORT_MS = 2 * 60_000
// Not 'scroll': an open chat scrolls by itself when a message arrives.
const EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const

/** Warns an inactive user, then signs them out (DEC-69). The server enforces the same limit. */
export function IdleSignOut({ timeoutMs }: { timeoutMs: number }) {
  const { t } = useTranslation()
  const signOut = useIdleSignOut()
  const [warning, setWarning] = useState(false)

  useEffect(() => {
    let ended = false
    let lastReport = Date.now()
    markActive()

    function end() {
      if (ended) return
      ended = true
      setLastFarmId(null)
      signOut()
    }

    function check() {
      if (ended) return
      const idle = idleMs()
      if (idle >= timeoutMs) return end()
      setWarning(idle >= timeoutMs - WARNING_MS)
      const now = Date.now()
      // Only if there was activity since the last report.
      if (now - lastReport >= REPORT_MS && now - idle > lastReport) {
        lastReport = now
        api.get('/auth/me/').catch((error: unknown) => {
          if (isApiError(error, 401, 403)) end()
        })
      }
    }

    function onActivity() {
      // After sleep, the first movement can come before the timer: that is too late.
      if (ended || idleMs() >= timeoutMs) return end()
      markActive()
      setWarning(false)
    }

    const timer = window.setInterval(check, CHECK_MS)
    const options = { capture: true, passive: true }
    EVENTS.forEach((name) => window.addEventListener(name, onActivity, options))
    document.addEventListener('visibilitychange', check)
    return () => {
      ended = true
      window.clearInterval(timer)
      EVENTS.forEach((name) => window.removeEventListener(name, onActivity, options))
      document.removeEventListener('visibilitychange', check)
    }
  }, [timeoutMs, signOut])

  if (!warning) return null
  return (
    <Alert
      role="alert"
      variant="warning"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-xl shadow-lg print:hidden"
    >
      {t('auth.idle.warning')}
    </Alert>
  )
}
