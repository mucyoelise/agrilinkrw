import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Alert } from './alert'
import { Button } from './button'

/** Section heading with optional actions, used inside the farm workspace (below the farm h1). */
export function SectionHeader({
  title,
  description,
  actions,
}: {
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-xl font-bold tracking-tight">{title}</h2>
        {description && <p className="text-muted-foreground mt-1 text-sm">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string
  body?: string
  action?: ReactNode
}) {
  return (
    <div className="bg-card rounded-lg border border-dashed p-8 text-center">
      <h3 className="text-lg font-bold">{title}</h3>
      {body && <p className="text-muted-foreground mx-auto mt-2 max-w-md text-sm">{body}</p>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  )
}

export function LoadError({ onRetry, message }: { onRetry: () => void; message?: string }) {
  const { t } = useTranslation()
  return (
    <Alert variant="error" className="flex flex-wrap items-center gap-3">
      {message ?? t('errors.loadFailed')}
      <Button size="sm" variant="outline" onClick={onRetry}>
        {t('common.retry')}
      </Button>
    </Alert>
  )
}

/** Previous/next paging for DRF page-number pagination. */
export function Pager({
  page,
  count,
  pageSize,
  onPage,
}: {
  page: number
  count: number
  pageSize: number
  onPage: (page: number) => void
}) {
  const { t } = useTranslation()
  const pages = Math.max(1, Math.ceil(count / pageSize))
  if (pages <= 1) return null
  return (
    <nav aria-label={t('pager.label')} className="flex items-center justify-between gap-3 pt-2">
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        {t('pager.previous')}
      </Button>
      <span className="text-muted-foreground text-sm">{t('pager.status', { page, pages })}</span>
      <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        {t('pager.next')}
      </Button>
    </nav>
  )
}
