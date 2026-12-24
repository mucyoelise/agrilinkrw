import { useTranslation } from 'react-i18next'

import { PLATFORM_ROLES, type PlatformRole } from './api'

export function RoleCheckboxes({
  value,
  onChange,
  error,
}: {
  value: PlatformRole[]
  onChange: (roles: PlatformRole[]) => void
  error?: string
}) {
  const { t } = useTranslation()
  return (
    <fieldset className="space-y-2" aria-describedby={error ? 'roles-error' : undefined}>
      <legend className="text-sm font-medium">{t('roles.legend')}</legend>
      <p className="text-muted-foreground text-xs">{t('roles.hint')}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {PLATFORM_ROLES.map((role) => {
          const checked = value.includes(role)
          return (
            <label
              key={role}
              className="has-[:checked]:border-primary has-[:checked]:bg-accent/50 flex cursor-pointer items-start gap-2 rounded-md border p-3 text-sm"
            >
              <input
                type="checkbox"
                className="accent-primary mt-0.5 size-4"
                checked={checked}
                onChange={() =>
                  onChange(checked ? value.filter((r) => r !== role) : [...value, role])
                }
              />
              <span>
                <span className="block font-medium">{t(`roles.${role}.label`)}</span>
                <span className="text-muted-foreground text-xs">{t(`roles.${role}.hint`)}</span>
              </span>
            </label>
          )
        })}
      </div>
      {error && (
        <p id="roles-error" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </fieldset>
  )
}
