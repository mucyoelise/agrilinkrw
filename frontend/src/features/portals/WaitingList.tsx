import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import type { NotificationItem } from './notifications'

export function WaitingList({ items }: { items: NotificationItem[] }) {
  const { t } = useTranslation()
  return (
    <ul className="bg-card divide-y rounded-lg border shadow-sm">
      {items.map((item) => (
        <li key={`${item.key}-${item.coop?.id ?? ''}`}>
          <Link to={item.to} className="hover:bg-accent/40 flex items-center gap-3 p-4 text-sm">
            <span className="bg-warning-soft text-warning-soft-foreground min-w-8 rounded-full px-2 py-0.5 text-center font-bold tabular-nums">
              {item.count}
            </span>{' '}
            <span className="font-medium">
              {t(`notifications.items.${item.key}`, { name: item.coop?.name })}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
