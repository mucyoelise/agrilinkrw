import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { CheckIcon, ChevronDownIcon } from '@/components/ui/icons'
import { useCurrentUser } from '@/features/auth/api'
import { cn } from '@/lib/utils'

import { PORTAL_HOME, portalLabelKey, usePortal } from './portal'

/**
 * The portal switcher of the phone menu. Every choice is a link, so choosing the current one
 * again also opens it. Hidden when the account has only one portal.
 */
export function PortalMenu() {
  const { t } = useTranslation()
  const listId = useId()
  const [open, setOpen] = useState(false)
  const { data: user } = useCurrentUser()
  const { portal, portals, choose } = usePortal()
  if (!user || !portal || portals.length < 2) return null

  return (
    <div className="border-sidebar-border overflow-hidden rounded-md border">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen(!open)}
        className="hover:bg-sidebar-accent flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm font-bold text-white -outline-offset-2"
      >
        <span className="sr-only">{t('portals.switch')}:</span>{' '}
        <span className="min-w-0 flex-1 truncate">{t(portalLabelKey(portal, user))}</span>
        <ChevronDownIcon className={cn('size-5 shrink-0', open && 'rotate-180')} />
      </button>
      <ul id={listId} hidden={!open} className="border-sidebar-border border-t p-1">
        {portals.map((value) => (
          <li key={value}>
            <Link
              to={PORTAL_HOME[value]}
              aria-current={value === portal ? 'true' : undefined}
              onClick={() => choose(value)}
              className={cn(
                'hover:bg-sidebar-accent flex min-h-11 items-center gap-2 rounded-md px-2 py-2 text-sm font-bold text-white -outline-offset-2',
                value === portal && 'bg-sidebar-accent text-sidebar-accent-foreground',
              )}
            >
              <span className="min-w-0 flex-1 break-words">{t(portalLabelKey(value, user))}</span>
              {value === portal && <CheckIcon className="size-4 shrink-0" />}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
