import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatKigaliDateTime } from '@/lib/format'

import { fetchHealth, type HealthResponse } from './health'

type State =
  { kind: 'loading' } | { kind: 'loaded'; health: HealthResponse } | { kind: 'unreachable' }

export function HealthStatusCard() {
  const { t, i18n } = useTranslation()
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    fetchHealth().then(
      (health) => {
        if (!cancelled) setState({ kind: 'loaded', health })
      },
      () => {
        if (!cancelled) setState({ kind: 'unreachable' })
      },
    )
    return () => {
      cancelled = true
    }
  }, [attempt])

  const retry = () => {
    setState({ kind: 'loading' })
    setAttempt((n) => n + 1)
  }

  const ok = state.kind === 'loaded' && state.health.status === 'ok'

  return (
    <Card aria-labelledby="health-title">
      <CardHeader className="flex-row items-center justify-between gap-3">
        <CardTitle id="health-title">{t('health.title')}</CardTitle>
        {state.kind === 'loaded' && (
          <Badge variant={ok ? 'success' : 'warning'}>
            {ok ? t('health.statusOk') : t('health.statusDegraded')}
          </Badge>
        )}
        {state.kind === 'unreachable' && (
          <Badge variant="destructive">{t('health.statusDown')}</Badge>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        <div role="status" aria-live="polite" className="text-sm">
          {state.kind === 'loading' && (
            <p className="text-muted-foreground">{t('health.checking')}</p>
          )}
          {state.kind === 'loaded' && (
            <>
              <p>{ok ? t('health.ok') : t('health.degraded')}</p>
              <p className="text-muted-foreground mt-1 text-xs">
                {t('health.checkedAt', {
                  time: formatKigaliDateTime(state.health.time, i18n.resolvedLanguage),
                })}
                {' · '}
                {t('health.version', { version: state.health.version })}
              </p>
            </>
          )}
          {state.kind === 'unreachable' && <p>{t('health.unreachable')}</p>}
        </div>
        {state.kind !== 'loading' && (
          <Button variant="outline" size="sm" onClick={retry}>
            {t('health.retry')}
          </Button>
        )}
      </CardContent>
    </Card>
  )
}
