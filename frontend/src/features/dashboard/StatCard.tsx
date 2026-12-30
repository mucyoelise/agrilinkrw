import type { ComponentType } from 'react'

import { cn } from '@/lib/utils'

export function StatCard({
  label,
  icon: Icon,
  value,
  detail,
  tone,
}: {
  label: string
  icon: ComponentType
  value: string
  detail: string
  tone?: 'warning' | 'destructive'
}) {
  return (
    <div
      className={cn(
        'bg-card min-w-0 rounded-lg border p-3 shadow-sm sm:p-4',
        tone === 'warning' && 'border-warning/70',
        tone === 'destructive' && 'border-destructive/50',
      )}
    >
      <dt className="text-muted-foreground flex items-center justify-between gap-2 text-sm">
        {label}
        <span
          className={cn(
            'bg-secondary text-primary flex size-8 shrink-0 items-center justify-center rounded-md sm:size-9',
            tone === 'warning' && 'bg-warning-soft text-warning-soft-foreground',
            tone === 'destructive' && 'bg-destructive-soft text-destructive-soft-foreground',
          )}
        >
          <Icon />
        </span>
      </dt>
      <dd>
        <span
          className={cn(
            'mt-1 block text-lg font-bold tracking-tight break-words tabular-nums sm:text-2xl',
            tone === 'destructive' && 'text-destructive',
          )}
        >
          {value}
        </span>
        <span className="text-muted-foreground mt-1 block text-xs">{detail}</span>
      </dd>
    </div>
  )
}
