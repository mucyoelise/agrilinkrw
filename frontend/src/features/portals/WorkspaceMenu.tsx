import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'

import { CheckIcon, ChevronDownIcon } from '@/components/ui/icons'
import { useCurrentUser } from '@/features/auth/api'
import { useFarms } from '@/features/farms/api'
import {
  currentArea,
  inSection,
  SECTION_HOME,
  sectionQuery,
  type FarmSection,
} from '@/features/farms/section'
import { cn } from '@/lib/utils'

import { PORTAL_HOME, portalLabelKey, usePortal, type Portal } from './portal'

type Choice = { key: string; label: string; to: string; portal: Portal; nested?: boolean }

const SECTIONS: FarmSection[] = ['crop', 'livestock']

/**
 * The phone menu's one place to choose a portal, a group of farms or a single farm. Every choice
 * is a link, so choosing the current one again also opens it. Hidden when there is no choice.
 */
export function WorkspaceMenu() {
  const { t } = useTranslation()
  const listId = useId()
  const [open, setOpen] = useState(false)
  const { pathname, search } = useLocation()
  const { data: user } = useCurrentUser()
  const { portal, portals, choose } = usePortal()
  const hasFarms = portals.includes('user')
  const all = useFarms(undefined, hasFarms).data?.results ?? []
  if (!user || !portal) return null

  const area = currentArea(pathname, search, all)
  const onFinance = area === 'finance'
  // In Finance, a farm opens its money there; workers cannot see it.
  const farms = onFinance ? all.filter((farm) => farm.my_role !== 'worker') : all

  const choices: Choice[] = portals.flatMap((value) => {
    const own: Choice = {
      key: value,
      label: t(portalLabelKey(value, user)),
      to: PORTAL_HOME[value],
      portal: value,
    }
    if (value !== 'user' || farms.length === 0) return [own]
    const nested = { portal: value, nested: true }
    return [
      own,
      {
        ...nested,
        key: 'farms',
        label: t('farms.switcher.all'),
        to: onFinance ? '/finance' : '/farms',
      },
      ...SECTIONS.filter((section) => farms.some((farm) => inSection(section, farm))).map(
        (section) => ({
          ...nested,
          key: section,
          label: t(`sections.${section}.all`),
          to: SECTION_HOME[section],
        }),
      ),
      ...farms.map((farm) => ({
        ...nested,
        key: `farm-${farm.id}`,
        label: farm.name,
        to: onFinance ? `/finance?farm=${farm.id}` : `/farms/${farm.id}${sectionQuery(farm, area)}`,
      })),
    ]
  })
  if (choices.length < 2) return null

  const farmId =
    /^\/farms\/(\d+)(\/|$)/.exec(pathname)?.[1] ??
    (onFinance ? new URLSearchParams(search).get('farm') : null)
  const currentKey = farmId
    ? `farm-${farmId}`
    : onFinance || /^\/farms\/?$/.test(pathname)
      ? 'farms'
      : (SECTIONS.find((section) => pathname.replace(/\/$/, '') === SECTION_HOME[section]) ??
        portal)
  const current =
    choices.find((choice) => choice.key === currentKey) ??
    choices.find((choice) => choice.key === portal)

  return (
    <div className="border-sidebar-border overflow-hidden rounded-md border">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen(!open)}
        className="hover:bg-sidebar-accent flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm font-bold text-white -outline-offset-2"
      >
        <span className="sr-only">{t('portals.workspace')}:</span>{' '}
        <span className="min-w-0 flex-1 truncate">{current?.label}</span>
        <ChevronDownIcon className={cn('size-5 shrink-0', open && 'rotate-180')} />
      </button>
      <ul
        id={listId}
        hidden={!open}
        className="border-sidebar-border max-h-[45dvh] overflow-y-auto border-t p-1"
      >
        {choices.map((choice) => {
          const selected = choice === current
          return (
            <li key={choice.key}>
              <Link
                to={choice.to}
                aria-current={selected ? 'true' : undefined}
                onClick={() => choose(choice.portal)}
                className={cn(
                  'hover:bg-sidebar-accent flex min-h-11 items-center gap-2 rounded-md px-2 py-2 text-sm -outline-offset-2',
                  choice.nested ? 'pl-6' : 'font-bold text-white',
                  selected && 'bg-sidebar-accent text-sidebar-accent-foreground',
                )}
              >
                <span className="min-w-0 flex-1 break-words">{choice.label}</span>
                {selected && <CheckIcon className="size-4 shrink-0" />}
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
