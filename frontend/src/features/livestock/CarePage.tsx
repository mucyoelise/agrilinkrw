import { useTranslation } from 'react-i18next'

import { LoadingState } from '@/components/ui/loading'
import { EmptyState, LoadError, SectionHeader } from '@/components/ui/states'
import { useFarmContext } from '@/features/farms/farmContext'

import { useReminders } from './care'
import { UpcomingCare } from './UpcomingCare'

/** Care reminders of one farm. Records themselves are kept with each animal or batch. */
export function CarePage() {
  const { t } = useTranslation()
  const { farm } = useFarmContext()
  const reminders = useReminders(farm.id, 30)
  return (
    <div className="space-y-5">
      <SectionHeader title={t('care.page.title')} description={t('care.page.description')} />
      {reminders.isPending && <LoadingState label={t('common.loading')} />}
      {reminders.isError && <LoadError onRetry={() => void reminders.refetch()} />}
      {reminders.data?.length === 0 && (
        <EmptyState title={t('care.page.emptyTitle')} body={t('care.page.emptyBody')} />
      )}
      <UpcomingCare />
    </div>
  )
}
