import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { buttonVariants } from '@/components/ui/button-variants'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { SubmitButton } from '@/components/ui/submit-button'
import { toFormErrors } from '@/lib/errors'

import { useConfirmPasswordReset } from './api'
import { AuthCard } from './AuthCard'

export function ResetPasswordPage() {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const uid = params.get('uid') ?? ''
  const token = params.get('token') ?? ''
  const confirmReset = useConfirmPasswordReset()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [mismatch, setMismatch] = useState(false)
  const errors = toFormErrors(confirmReset.error, t)

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (password !== confirm) {
      setMismatch(true)
      return
    }
    setMismatch(false)
    confirmReset.mutate({ uid, token, new_password: password })
  }

  if (!uid || !token) {
    return (
      <AuthCard title={t('auth.reset.title')}>
        <Alert variant="error">{t('auth.reset.invalidLink')}</Alert>
        <Link
          to="/forgot-password"
          className={buttonVariants({ variant: 'outline', className: 'mt-4' })}
        >
          {t('auth.reset.requestNew')}
        </Link>
      </AuthCard>
    )
  }

  return (
    <AuthCard title={t('auth.reset.title')} description={t('auth.reset.description')}>
      {confirmReset.isSuccess ? (
        <div className="space-y-4">
          <Alert variant="success">{t('auth.reset.done')}</Alert>
          <Link to="/login" className={buttonVariants()}>
            {t('auth.login.submit')}
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {errors.form && (
            <Alert variant="error">
              {errors.form}{' '}
              <Link to="/forgot-password" className="underline">
                {t('auth.reset.requestNew')}
              </Link>
            </Alert>
          )}
          <Field
            label={t('fields.newPassword')}
            hint={t('fields.passwordHint')}
            error={errors.fields.new_password}
          >
            <Input
              type="password"
              autoComplete="new-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <Field
            label={t('fields.confirmPassword')}
            error={mismatch ? t('errors.passwordMismatch') : undefined}
          >
            <Input
              type="password"
              autoComplete="new-password"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </Field>
          <SubmitButton pending={confirmReset.isPending} pendingLabel={t('common.saving')}>
            {t('auth.reset.submit')}
          </SubmitButton>
        </form>
      )}
    </AuthCard>
  )
}
