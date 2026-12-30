import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router'

import { Select } from '@/components/ui/select'

import { useFarms } from './api'
import { currentArea, inSection, SECTION_HOME, sectionQuery } from './section'

/**
 * Switches the active farm among those that fit the current section. The farm id in the URL is
 * re-authorized by the API on each request.
 */
export function FarmSwitcher() {
  const { t } = useTranslation()
  const id = useId()
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const all = useFarms().data?.results ?? []
  const area = currentArea(pathname, search, all)
  const farms = all.filter((farm) =>
    area === 'finance' ? farm.my_role !== 'worker' : !area || inSection(area, farm),
  )
  const current =
    /^\/farms\/(\d+)(\/|$)/.exec(pathname)?.[1] ??
    (area === 'finance' ? (new URLSearchParams(search).get('farm') ?? '') : '')

  if (farms.length === 0) return null

  function open(value: string) {
    if (area === 'finance') return navigate(value ? `/finance?farm=${value}` : '/finance')
    const farm = farms.find((f) => String(f.id) === value)
    if (!farm) return navigate(area ? SECTION_HOME[area] : '/farms')
    return navigate(`/farms/${farm.id}${sectionQuery(farm, area)}`)
  }

  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="sr-only">
        {t('farms.switcher.label')}
      </label>
      <Select
        id={id}
        className="h-9 max-w-[8.5rem] sm:max-w-[14rem]"
        value={current}
        onChange={(e) => void open(e.target.value)}
      >
        <option value="">
          {t(
            area === 'crop' || area === 'livestock' ? `sections.${area}.all` : 'farms.switcher.all',
          )}
        </option>
        {farms.map((farm) => (
          <option key={farm.id} value={farm.id}>
            {farm.name}
          </option>
        ))}
      </Select>
    </div>
  )
}
