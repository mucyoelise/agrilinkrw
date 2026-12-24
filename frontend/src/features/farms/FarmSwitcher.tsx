import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useMatch, useNavigate } from 'react-router'

import { Select } from '@/components/ui/input'

import { useFarms } from './api'

/** Switches the active farm. The farm id in the URL is re-authorized by the API on each request. */
export function FarmSwitcher() {
  const { t } = useTranslation()
  const id = useId()
  const navigate = useNavigate()
  const farms = useFarms()
  const match = useMatch('/farms/:farmId/*')
  const current =
    match?.params.farmId && /^\d+$/.test(match.params.farmId) ? match.params.farmId : ''

  if (!farms.data || farms.data.count === 0) return null

  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="sr-only">
        {t('farms.switcher.label')}
      </label>
      <Select
        id={id}
        className="h-9 max-w-[8.5rem] sm:max-w-[14rem]"
        value={current}
        onChange={(e) => navigate(e.target.value ? `/farms/${e.target.value}` : '/farms')}
      >
        <option value="">{t('farms.switcher.all')}</option>
        {farms.data.results.map((farm) => (
          <option key={farm.id} value={farm.id}>
            {farm.name}
          </option>
        ))}
      </Select>
    </div>
  )
}
