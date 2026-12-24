import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { toFormErrors } from '@/lib/errors'

import { useCurrentUser, useResendVerification } from './api'

export function EmailVerificationBanner() {
  const { t } = useTranslation()
  const { data: user } = useCurrentUser()
  const resend = useResendVerification()

  if (!user || user.email_verified) return null

  return (
    <div className="bg-warning-soft border-b">
      <div
        role="status"
        className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-sm sm:px-6 lg:px-[30px]"
      >
        <span>{t('auth.banner.unverified', { email: user.email })}</span>
        {resend.isSuccess ? (
          <span className="font-medium">{t('auth.banner.sent')}</span>
        ) : (
          <Button
            variant="link"
            size="sm"
            className="h-auto px-0"
            disabled={resend.isPending}
            onClick={() => resend.mutate()}
          >
            {t('auth.banner.resend')}
          </Button>
        )}
        {resend.isError && (
          <span className="text-destructive">{toFormErrors(resend.error, t).form}</span>
        )}
      </div>
    </div>
  )
}
