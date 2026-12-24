import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

import { Select } from '@/components/ui/input'
import { useCurrentUser } from '@/features/auth/api'

import { PORTAL_HOME, usePortal, type Portal } from './portal'

/** Switches between the portals of one account; hidden when there is only one. */
export function PortalSwitcher() {
  const { t } = useTranslation()
  const id = useId()
  const navigate = useNavigate()
  const { data: user } = useCurrentUser()
  const { portal, portals, choose } = usePortal()
  if (!user || !portal || portals.length < 2) return null

  const isFarmer = user.roles.includes('farmer') || !user.roles.some((r) => r !== 'transporter')
  const label = (value: Portal) =>
    t(value === 'user' ? `portals.${isFarmer ? 'farmer' : 'trader'}` : `portals.${value}`)

  return (
    <div>
      <label htmlFor={id} className="sr-only">
        {t('portals.switch')}
      </label>
      <Select
        id={id}
        className="h-9 max-w-[11rem] font-medium"
        value={portal}
        onChange={(e) => {
          const next = e.target.value as Portal
          choose(next)
          navigate(PORTAL_HOME[next])
        }}
      >
        {portals.map((value) => (
          <option key={value} value={value}>
            {label(value)}
          </option>
        ))}
      </Select>
    </div>
  )
}
