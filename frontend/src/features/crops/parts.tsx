import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { formatRWF } from '@/lib/format'
import { cn } from '@/lib/utils'

import type { CycleFinance, CycleStatus, QuantityTotal } from './api'

const STATUS_VARIANT = {
  planned: 'outline',
  growing: 'success',
  harvested: 'secondary',
  failed: 'destructive',
} as const

export function CycleStatusBadge({ status }: { status: CycleStatus }) {
  const { t } = useTranslation()
  return <Badge variant={STATUS_VARIANT[status]}>{t(`cycleStatuses.${status}`)}</Badge>
}

/** "570.5 kg + 3 bags": units are listed separately, never added together. */
export function QuantityTotals({ totals }: { totals: QuantityTotal[] }) {
  const { t, i18n } = useTranslation()
  if (totals.length === 0) return <span>—</span>
  const locale = i18n.language === 'rw' ? 'rw-RW' : 'en-RW'
  return (
    <span>
      {totals
        .map((row) =>
          t(`harvestUnits.${row.unit}`, {
            count: Number(row.quantity),
            value: new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(
              Number(row.quantity),
            ),
          }),
        )
        .join(' + ')}
    </span>
  )
}

/** Recorded cost, income and profit, with a note that only recorded entries count. */
export function RecordedMoney({ finance, compact }: { finance: CycleFinance; compact?: boolean }) {
  const { t, i18n } = useTranslation()
  const profit = Number(finance.profit)
  const items = [
    { key: 'cost', value: finance.recorded_cost },
    { key: 'income', value: finance.recorded_income },
    { key: 'profit', value: finance.profit },
  ] as const
  return (
    <dl className={cn('grid gap-3', compact ? 'grid-cols-3 text-sm' : 'sm:grid-cols-3')}>
      {items.map(({ key, value }) => (
        <div key={key} className={cn(!compact && 'bg-muted/50 rounded-md p-3')}>
          <dt className="text-muted-foreground text-xs">{t(`crops.money.${key}`)}</dt>
          <dd
            className={cn(
              'font-semibold tabular-nums',
              !compact && 'text-lg',
              key === 'profit' && profit < 0 && 'text-destructive',
              key === 'profit' && profit > 0 && 'text-success',
            )}
          >
            {formatRWF(value, i18n.language)}
          </dd>
        </div>
      ))}
    </dl>
  )
}
