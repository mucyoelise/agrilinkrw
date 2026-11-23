import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { SubmitButton } from '@/components/ui/submit-button'
import { toFormErrors } from '@/lib/errors'

import { useRequestPasswordReset } from './api'
import { AuthCard } from './AuthCard'

export function ForgotPasswordPage() {
  const { t } = useTranslation()
  const request = useRequestPasswordReset()
  const [email, setEmail] = useState('')
  const errors = toFormErrors(request.error, t)

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    request.mutate({ email: email.trim() })
  }

  return (
    <AuthCard
      title={t('auth.forgot.title')}
      description={t('auth.forgot.description')}
      footer={
        <Link to="/login" className="text-primary underline underline-offset-4 hover:decoration-2">
          {t('auth.backToLogin')}
        </Link>
      }
    >
      {request.isSuccess ? (
        <Alert variant="success">{t('auth.forgot.sent')}</Alert>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {errors.form && <Alert variant="error">{errors.form}</Alert>}
          <Field label={t('fields.email')} error={errors.fields.email}>
            <Input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <SubmitButton pending={request.isPending} pendingLabel={t('common.sending')}>
            {t('auth.forgot.submit')}
          </SubmitButton>
        </form>
      )}
    </AuthCard>
  )
}
