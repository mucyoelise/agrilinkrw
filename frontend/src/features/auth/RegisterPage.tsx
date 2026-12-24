import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { buttonVariants } from '@/components/ui/button-variants'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { SubmitButton } from '@/components/ui/submit-button'
import type { Language } from '@/i18n'
import { toFormErrors } from '@/lib/errors'

import { useRegister, type PlatformRole } from './api'
import { AuthCard } from './AuthCard'
import { RoleCheckboxes } from './RoleCheckboxes'

export function RegisterPage() {
  const { t, i18n } = useTranslation()
  const register = useRegister()
  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    email: '',
    phone_number: '',
    password: '',
  })
  // Transport companies arrive from the transport page with their role chosen.
  const [params] = useSearchParams()
  const [roles, setRoles] = useState<PlatformRole[]>([
    params.get('role') === 'transporter' ? 'transporter' : 'farmer',
  ])
  const [confirm, setConfirm] = useState('')
  const [mismatch, setMismatch] = useState(false)
  const errors = toFormErrors(register.error, t)

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }))

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (form.password !== confirm) {
      setMismatch(true)
      return
    }
    setMismatch(false)
    register.mutate({
      ...form,
      email: form.email.trim(),
      roles,
      preferred_language: (i18n.resolvedLanguage ?? 'en') as Language,
    })
  }

  if (register.isSuccess) {
    return (
      <AuthCard
        title={t('auth.register.received')}
        description={t('auth.register.receivedBody', { email: form.email.trim() })}
      >
        <Link to="/" className={buttonVariants({ variant: 'outline' })}>
          {t('auth.register.home')}
        </Link>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      title={t('auth.register.title')}
      description={t('auth.register.description')}
      footer={
        <>
          {t('auth.register.haveAccount')}{' '}
          <Link
            to="/login"
            className="text-primary font-medium underline underline-offset-4 hover:decoration-2"
          >
            {t('auth.register.signIn')}
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {errors.form && <Alert variant="error">{errors.form}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('fields.firstName')} error={errors.fields.first_name}>
            <Input
              autoComplete="given-name"
              required
              value={form.first_name}
              onChange={set('first_name')}
            />
          </Field>
          <Field
            label={t('fields.lastName')}
            optional={t('common.optional')}
            error={errors.fields.last_name}
          >
            <Input autoComplete="family-name" value={form.last_name} onChange={set('last_name')} />
          </Field>
        </div>
        <Field label={t('fields.email')} error={errors.fields.email}>
          <Input
            type="email"
            autoComplete="email"
            required
            value={form.email}
            onChange={set('email')}
          />
        </Field>
        <Field
          label={t('fields.phone')}
          optional={t('common.optional')}
          hint={t('fields.phoneHint')}
          error={errors.fields.phone_number}
        >
          <Input
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="078 123 4567"
            value={form.phone_number}
            onChange={set('phone_number')}
          />
        </Field>
        <Field
          label={t('fields.password')}
          hint={t('fields.passwordHint')}
          error={errors.fields.password}
        >
          <Input
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={form.password}
            onChange={set('password')}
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
        <RoleCheckboxes value={roles} onChange={setRoles} error={errors.fields.roles} />
        <SubmitButton
          className="w-full"
          pending={register.isPending}
          pendingLabel={t('auth.register.pending')}
        >
          {t('auth.register.submit')}
        </SubmitButton>
      </form>
    </AuthCard>
  )
}
