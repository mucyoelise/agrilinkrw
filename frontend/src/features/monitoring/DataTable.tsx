import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

export type Column<T> = {
  key: string
  label: string
  numeric?: boolean
  render: (row: T) => ReactNode
}

/** Table used across the admin portal; scrolls sideways on small screens. */
export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
}: {
  caption: string
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string | number
}) {
  return (
    <div className="bg-card overflow-x-auto rounded-lg border shadow-sm">
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-muted/50 text-muted-foreground border-b text-left text-xs tracking-wider uppercase">
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn('p-3 font-medium whitespace-nowrap', column.numeric && 'text-right')}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={cn('p-3 align-top', column.numeric && 'text-right tabular-nums')}
                >
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
