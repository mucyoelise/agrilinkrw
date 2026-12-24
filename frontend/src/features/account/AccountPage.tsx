import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field } from '@/components/ui/field'
import { Input, Select } from '@/components/ui/input'
import { SubmitButton } from '@/components/ui/submit-button'
import {
  useChangePassword,
  useCurrentUser,
  useUpdateProfile,
  type CurrentUser,
} from '@/features/auth/api'
import { RoleCheckboxes } from '@/features/auth/RoleCheckboxes'
import { rememberLanguage, SUPPORTED_LANGUAGES } from '@/i18n'
import { toFormErrors } from '@/lib/errors'

export function AccountPage() {
  const { t } = useTranslation()
  const { data: user } = useCurrentUser()
  if (!user) return null
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold">{t('account.title')}</h1>
      <ProfileCard key={user.id} user={user} />
      <PasswordCard />
    </div>
  )
}

function ProfileCard({ user }: { user: CurrentUser }) {
  const { t, i18n } = useTranslation()
  const update = useUpdateProfile()
  const [form, setForm] = useState({
    first_name: user.first_name,
    last_name: user.last_name,
    phone_number: user.phone_number,
    preferred_language: user.preferred_language,
    roles: user.roles,
  })
  const errors = toFormErrors(update.error, t)

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    update.mutate(form, {
      onSuccess: (saved) => {
        setForm((f) => ({ ...f, phone_number: saved.phone_number }))
        rememberLanguage(saved.preferred_language)
        void i18n.changeLanguage(saved.preferred_language)
      },
    })
  }

  return (
    <Card aria-labelledby="profile-title">
      <CardHeader>
        <CardTitle id="profile-title">{t('account.profile')}</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {errors.form && <Alert variant="error">{errors.form}</Alert>}
          {update.isSuccess && <Alert variant="success">{t('account.saved')}</Alert>}
          <div className="space-y-1.5 text-sm">
            <p className="font-medium">{t('fields.email')}</p>
            <p className="flex flex-wrap items-center gap-2">
              {user.email}
              <Badge variant={user.email_verified ? 'success' : 'warning'}>
                {user.email_verified ? t('account.verified') : t('account.unverified')}
              </Badge>
            </p>
            <p className="text-muted-foreground text-xs">{t('account.emailReadonly')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('fields.firstName')} error={errors.fields.first_name}>
              <Input
                autoComplete="given-name"
                value={form.first_name}
                onChange={(e) => setForm({ ...form, first_name: e.target.value })}
              />
            </Field>
            <Field
              label={t('fields.lastName')}
              optional={t('common.optional')}
              error={errors.fields.last_name}
            >
              <Input
                autoComplete="family-name"
                value={form.last_name}
                onChange={(e) => setForm({ ...form, last_name: e.target.value })}
              />
            </Field>
          </div>
          <Field
            label={t('fields.phone')}
            optional={t('common.optional')}
            hint={t('account.phoneUnverified')}
            error={errors.fields.phone_number}
          >
            <Input
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="078 123 4567"
              value={form.phone_number}
              onChange={(e) => setForm({ ...form, phone_number: e.target.value })}
            />
          </Field>
          <Field label={t('account.language')} error={errors.fields.preferred_language}>
            <Select
              value={form.preferred_language}
              onChange={(e) =>
                setForm({
                  ...form,
                  preferred_language: e.target.value as CurrentUser['preferred_language'],
                })
              }
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {t(`language.${lang}`)}
                </option>
              ))}
            </Select>
          </Field>
          {!user.is_system_admin && (
            <RoleCheckboxes
              value={form.roles}
              onChange={(roles) => setForm({ ...form, roles })}
              error={errors.fields.roles}
            />
          )}
          <SubmitButton pending={update.isPending} pendingLabel={t('common.saving')}>
            {t('common.saveChanges')}
          </SubmitButton>
        </form>
      </CardContent>
    </Card>
  )
}

function PasswordCard() {
  const { t } = useTranslation()
  const change = useChangePassword()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const errors = toFormErrors(change.error, t)

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    change.mutate(
      { current_password: current, new_password: next },
      {
        onSuccess: () => {
          setCurrent('')
          setNext('')
        },
      },
    )
  }

  return (
    <Card aria-labelledby="password-title">
      <CardHeader>
        <CardTitle id="password-title">{t('account.password.title')}</CardTitle>
        <CardDescription>{t('account.password.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {errors.form && <Alert variant="error">{errors.form}</Alert>}
          {change.isSuccess && <Alert variant="success">{t('account.password.done')}</Alert>}
          <Field label={t('fields.currentPassword')} error={errors.fields.current_password}>
            <Input
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </Field>
          <Field
            label={t('fields.newPassword')}
            hint={t('fields.passwordHint')}
            error={errors.fields.new_password}
          >
            <Input
              type="password"
              autoComplete="new-password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
            />
          </Field>
          <SubmitButton pending={change.isPending} pendingLabel={t('common.saving')}>
            {t('account.password.submit')}
          </SubmitButton>
        </form>
      </CardContent>
    </Card>
  )
}
