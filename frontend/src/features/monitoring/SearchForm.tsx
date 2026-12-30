import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { filterControlClass, filterLabelClass, Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { cn } from '@/lib/utils'

export function SearchForm({
  label,
  initial = '',
  onSearch,
  children,
}: {
  label: string
  initial?: string
  onSearch: (q: string) => void
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const [q, setQ] = useState(initial)
  return (
    <form
      role="search"
      className="flex flex-wrap items-center gap-3"
      onSubmit={(event: FormEvent) => {
        event.preventDefault()
        onSearch(q.trim())
      }}
    >
      <Input
        type="search"
        aria-label={label}
        placeholder={label}
        className="max-w-md flex-1 basis-56"
        maxLength={100}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <Button type="submit">{t('market.search.submit')}</Button>
      {children}
    </form>
  )
}

export function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: [value: string, label: string][]
  onChange: (value: string) => void
}) {
  const { t } = useTranslation()
  return (
    <label className={filterLabelClass}>
      <span className="text-muted-foreground">{label}</span>
      <Select
        className={cn(filterControlClass, 'sm:w-44')}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{t('system.people.all')}</option>
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </Select>
    </label>
  )
}
