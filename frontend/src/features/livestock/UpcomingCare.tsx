import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useFarmContext } from '@/features/farms/farmContext'
import { serverLabel } from '@/i18n/serverNames'
import { toFormErrors } from '@/lib/errors'
import { formatCalendarDate } from '@/lib/format'

import {
  reminderPath,
  reminderTitle,
  useReminders,
  useResolveReminder,
  type Reminder,
} from './care'

/** Open care reminders for the next 30 days (overdue first), with a dismiss action. */
export function UpcomingCare() {
  const { t } = useTranslation()
  const { farm } = useFarmContext()
  const reminders = useReminders(farm.id, 30)
  if (!reminders.data || reminders.data.length === 0) return null
  return (
    <section
      aria-labelledby="upcoming-care"
      className="bg-card space-y-3 rounded-lg border p-4 shadow-sm"
    >
      <h3 id="upcoming-care" className="font-bold">
        {t('care.reminders.title')}
      </h3>
      <ReminderList items={reminders.data} />
    </section>
  )
}

/** "Inka #015": the animal's name is translated, a batch keeps the name the farm gave it. */
function targetName({ target }: Reminder): string {
  return target.kind === 'batch' ? target.label : serverLabel(target.label)
}

export function ReminderList({ items, compact }: { items: Reminder[]; compact?: boolean }) {
  const { t, i18n } = useTranslation()
  const { farm } = useFarmContext()
  const resolve = useResolveReminder(farm.id)
  return (
    <>
      {resolve.isError && <Alert variant="error">{toFormErrors(resolve.error, t).form}</Alert>}
      <ul className="divide-y">
        {items.map((item) => (
          <li
            key={`${item.type}-${item.record_id}`}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm"
          >
            <div className="min-w-0 flex-1 basis-48">
              <p className="font-medium break-words">{reminderTitle(item, t)}</p>
              <p className="text-muted-foreground text-xs">
                <Link
                  to={reminderPath(farm.id, item.target)}
                  className="text-primary underline underline-offset-4 hover:decoration-2"
                >
                  {targetName(item)}
                </Link>
                {!compact && ` · ${formatCalendarDate(item.due_date, i18n.language)}`}
                {item.overdue && (
                  <Badge variant="warning" className="ml-2">
                    {t('care.reminders.overdue')}
                  </Badge>
                )}
              </p>
            </div>
            {!compact && (
              <Button
                variant="ghost"
                size="sm"
                disabled={resolve.isPending}
                aria-label={t('care.reminders.dismissNamed', {
                  title: reminderTitle(item, t),
                  target: targetName(item),
                })}
                onClick={() => resolve.mutate(item)}
              >
                {t('care.reminders.dismiss')}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}
