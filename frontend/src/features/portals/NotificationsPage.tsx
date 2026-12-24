import { useTranslation } from 'react-i18next'

import { LoadingState } from '@/components/ui/spinner'
import { EmptyState, LoadError } from '@/components/ui/states'

import { useWaitingItems } from './notifications'
import { usePortal } from './portal'
import { WaitingList } from './WaitingList'

export function NotificationsPage() {
  const { t } = useTranslation()
  const waiting = useWaitingItems(true, usePortal().portals)
  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{t('notifications.title')}</h1>
        <p className="text-muted-foreground text-sm">{t('notifications.description')}</p>
      </div>
      {waiting.isPending && <LoadingState label={t('common.loading')} />}
      {waiting.isError && <LoadError onRetry={waiting.refetch} />}
      {waiting.items.length > 0 && <WaitingList items={waiting.items} />}
      {!waiting.isPending && !waiting.isError && waiting.items.length === 0 && (
        <EmptyState title={t('notifications.emptyTitle')} body={t('notifications.emptyBody')} />
      )}
    </div>
  )
}
