import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { buttonVariants } from '@/components/ui/button-variants'
import { InlineProgress } from '@/components/ui/spinner'
import { toFormErrors } from '@/lib/errors'

import { useCurrentUser, useVerifyEmail } from './api'
import { AuthCard } from './AuthCard'

export function VerifyEmailPage() {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const verify = useVerifyEmail(token)
  const { data: user } = useCurrentUser()
  const continueTo = user ? '/welcome' : '/login'

  let content
  if (!token) {
    content = <Alert variant="error">{t('auth.verify.missingToken')}</Alert>
  } else if (verify.isPending) {
    content = <InlineProgress label={t('auth.verify.checking')} />
  } else if (verify.isError) {
    content = (
      <Alert variant="error">
        {toFormErrors(verify.error, t).form} {t('auth.verify.resendHint')}
      </Alert>
    )
  } else {
    content = <Alert variant="success">{t('auth.verify.done')}</Alert>
  }

  return (
    <AuthCard title={t('auth.verify.title')}>
      <div className="space-y-4">
        {content}
        {!verify.isPending || !token ? (
          <Link to={continueTo} className={buttonVariants({ variant: 'outline' })}>
            {t('common.continue')}
          </Link>
        ) : null}
      </div>
    </AuthCard>
  )
}
