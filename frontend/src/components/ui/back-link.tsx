import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, type LinkProps } from 'react-router'

import { cn } from '@/lib/utils'

import { ArrowLeftIcon } from './icons'

/** The way back to the page above this one; `children` is that page's name. */
export function BackLink({
  to,
  className,
  children,
}: {
  to: LinkProps['to']
  className?: string
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <Link
      to={to}
      className={cn(
        'group bg-card text-primary hover:bg-accent hover:text-accent-foreground flex min-h-11 w-fit max-w-full items-center gap-2 rounded-md border py-1.5 pr-4 pl-3 text-sm font-bold shadow-xs transition-colors sm:min-h-9',
        className,
      )}
    >
      <ArrowLeftIcon className="size-4 shrink-0 transition-transform motion-safe:group-hover:-translate-x-0.5" />
      <span className="min-w-0 truncate">
        <span className="sr-only">{t('common.backTo')}</span> {children}
      </span>
    </Link>
  )
}
