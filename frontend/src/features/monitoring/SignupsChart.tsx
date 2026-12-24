import { useTranslation } from 'react-i18next'

import { formatCalendarDate } from '@/lib/format'

import type { SignupDay } from './api'

/** One column per day. The table below carries the same numbers for screen readers and print. */
export function SignupsChart({ days }: { days: SignupDay[] }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const max = Math.max(1, ...days.map((d) => d.count))
  const label = (date: string) => formatCalendarDate(date, lang, { day: 'numeric', month: 'short' })

  return (
    <div>
      <div aria-hidden="true">
        <div className="flex h-40 border-b">
          {days.map((day) => (
            <div key={day.date} className="group relative flex flex-1 items-end justify-center">
              <div
                className="bg-primary group-hover:bg-accent-foreground w-full max-w-6 rounded-t-sm"
                style={{ height: `${(day.count / max) * 80}%`, marginInline: 1 }}
              />
              <span className="bg-foreground text-background pointer-events-none absolute top-0 z-10 hidden rounded-md px-2 py-1 text-xs whitespace-nowrap group-hover:block">
                {label(day.date)}: {day.count}
              </span>
            </div>
          ))}
        </div>
        <div className="text-muted-foreground mt-1.5 flex justify-between text-xs">
          <span>{label(days[0].date)}</span>
          <span>{label(days[days.length - 1].date)}</span>
        </div>
      </div>
      <details className="mt-3 text-sm">
        <summary className="text-primary cursor-pointer font-medium">
          {t('monitor.signups.table')}
        </summary>
        <table className="mt-2 w-full">
          <thead className="text-muted-foreground border-b text-left text-xs">
            <tr>
              <th scope="col" className="py-1.5 font-medium">
                {t('monitor.signups.date')}
              </th>
              <th scope="col" className="py-1.5 text-right font-medium">
                {t('monitor.signups.count')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {days.map((day) => (
              <tr key={day.date}>
                <td className="py-1.5">{formatCalendarDate(day.date, lang)}</td>
                <td className="py-1.5 text-right tabular-nums">{day.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}
