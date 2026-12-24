import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Alert } from '@/components/ui/alert'

/** Shown instead of a form that needs a role the person doesn't have. The API enforces it. */
export function RoleNeeded({ to }: { to: 'farm' | 'shop' | 'transport' }) {
  const { t } = useTranslation()
  return (
    <Alert variant="info">
      {t(`roleRequests.needed.${to}`)}{' '}
      <Link
        to="/account#roles"
        className="font-medium underline underline-offset-4 hover:decoration-2"
      >
        {t('roleRequests.needed.action')}
      </Link>
    </Alert>
  )
}
