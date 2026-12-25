import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { SubmitButton } from '@/components/ui/submit-button'
import { wasIdleSignOut } from '@/lib/activity'
import { toFormErrors } from '@/lib/errors'

import { useLogin } from './api'
import { AuthCard } from './AuthCard'

export function LoginPage() {
  const { t } = useTranslation()
  const login = useLogin()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const errors = toFormErrors(login.error, t)

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    // On success GuestOnly redirects to the safe ?next= target.
    login.mutate({ email: email.trim(), password })
  }

  return (
    <AuthCard
      title={t('auth.login.title')}
      description={t('auth.login.description')}
      footer={
        <>
          {t('auth.login.noAccount')}{' '}
          <Link
            to="/register"
            className="text-primary font-medium underline underline-offset-4 hover:decoration-2"
          >
            {t('auth.login.createAccount')}
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {!login.error && wasIdleSignOut() && (
          <Alert variant="warning">{t('auth.idle.signedOut')}</Alert>
        )}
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
        <Field label={t('fields.password')} error={errors.fields.password}>
          <Input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SubmitButton pending={login.isPending} pendingLabel={t('auth.login.pending')}>
            {t('auth.login.submit')}
          </SubmitButton>
          <Link
            to="/forgot-password"
            className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
          >
            {t('auth.login.forgot')}
          </Link>
        </div>
      </form>
    </AuthCard>
  )
}
