import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { CheckIcon } from '@/components/ui/icons'
import { useCurrentUser } from '@/features/auth/api'
import type { FarmRole } from '@/features/farms/api'
import { formatCalendarDate } from '@/lib/format'
import { cn } from '@/lib/utils'

import { canEditActivity, useDeleteActivity, useUpdateActivity, type Activity } from './api'

type Props = {
  activity: Activity
  farmId: number
  role: FarmRole
  today: string
  /** Hide the date (e.g. inside a day column of the week view). */
  compact?: boolean
  onError?: (error: unknown) => void
}

/** One activity with its status toggle and, where allowed, edit/delete actions. */
export function ActivityItem({ activity, farmId, role, today, compact, onError }: Props) {
  const { t, i18n } = useTranslation()
  const { data: me } = useCurrentUser()
  const update = useUpdateActivity(farmId)
  const remove = useDeleteActivity(farmId)
  const done = activity.status === 'done'
  const overdue = !done && activity.date < today
  const canEdit = canEditActivity(role, activity, me?.id)
  const busy = update.isPending || remove.isPending

  function toggle() {
    update.mutate({ id: activity.id, status: done ? 'planned' : 'done' }, { onError })
  }

  function onDelete() {
    if (!window.confirm(t('activities.deleteConfirm', { title: activity.title }))) return
    remove.mutate(activity.id, { onError })
  }

  return (
    <div className={cn('flex min-w-0 items-start', compact ? 'gap-2 py-2' : 'gap-3 p-3')}>
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={t(done ? 'activities.markPlanned' : 'activities.markDone', {
          title: activity.title,
        })}
        disabled={busy}
        onClick={toggle}
        className={cn(
          'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors disabled:opacity-50',
          done ? 'bg-success border-success text-success-foreground' : 'hover:border-primary',
        )}
      >
        {done && <CheckIcon className="size-4" />}
      </button>
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            'font-medium break-words',
            compact && 'text-sm leading-snug',
            done && 'text-muted-foreground line-through',
          )}
        >
          {activity.title}
        </p>
        <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          {!compact && <span>{formatCalendarDate(activity.date, i18n.language)}</span>}
          {compact ? (
            <span>{t(`activityCategories.${activity.category}`)}</span>
          ) : (
            <Badge variant="outline">{t(`activityCategories.${activity.category}`)}</Badge>
          )}
          {activity.plot && <span className="break-words">{activity.plot.name}</span>}
          {overdue && <Badge variant="warning">{t('activities.overdue')}</Badge>}
        </div>
        {!compact && activity.details && (
          <p className="text-muted-foreground mt-1 line-clamp-2 text-sm whitespace-pre-line">
            {activity.details}
          </p>
        )}
      </div>
      {!compact && canEdit && (
        <div className="flex shrink-0 flex-wrap justify-end gap-1">
          <Link
            to={`/farms/${farmId}/activities/${activity.id}/edit`}
            className={buttonVariants({ variant: 'ghost', size: 'sm' })}
            aria-label={t('activities.editNamed', { title: activity.title })}
          >
            {t('common.edit')}
          </Link>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={onDelete}
            aria-label={t('activities.deleteNamed', { title: activity.title })}
          >
            {t('common.delete')}
          </Button>
        </div>
      )}
    </div>
  )
}
