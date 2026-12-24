import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Field } from '@/components/ui/field'
import { Input, Textarea } from '@/components/ui/input'
import { SubmitButton } from '@/components/ui/submit-button'
import { DistrictSelect } from '@/features/transport/parts'
import { toFormErrors } from '@/lib/errors'

import { useApply } from './api'

/** Apply to register a cooperative; a system administrator decides. */
export function ApplyPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const apply = useApply()
  const [form, setForm] = useState({
    name: '',
    description: '',
    address: '',
    registration_number: '',
  })
  const [district, setDistrict] = useState<number | null>(null)
  const [tried, setTried] = useState(false)
  const errors = toFormErrors(apply.error, t)
  const required = (filled: unknown) => (tried && !filled ? t('errors.required') : undefined)
  const bind = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
  })

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    setTried(true)
    if (!form.name.trim() || !district) return
    apply.mutate({ ...form, district }, { onSuccess: () => void navigate('/cooperatives') })
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <Link
          to="/cooperatives"
          className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
        >
          ← {t('coop.mine.title')}
        </Link>
        <h1 className="mt-1 text-2xl font-bold">{t('coop.apply.title')}</h1>
        <p className="text-muted-foreground mt-1 text-sm">{t('coop.apply.description')}</p>
      </div>
      <form
        onSubmit={onSubmit}
        noValidate
        className="bg-card space-y-5 rounded-lg border p-5 shadow-sm"
      >
        {errors.form && <Alert variant="error">{errors.form}</Alert>}
        <Field
          label={t('coop.fields.name')}
          error={required(form.name.trim()) ?? errors.fields.name}
        >
          <Input required maxLength={120} {...bind('name')} />
        </Field>
        <DistrictSelect
          label={t('coop.fields.location')}
          value={district}
          onChange={setDistrict}
          error={required(district) ?? errors.fields.district}
        />
        <Field
          label={t('coop.fields.address')}
          optional={t('common.optional')}
          error={errors.fields.address}
        >
          <Input maxLength={255} {...bind('address')} />
        </Field>
        <Field
          label={t('coop.fields.registrationNumber')}
          optional={t('common.optional')}
          hint={t('coop.fields.registrationNumberHint')}
          error={errors.fields.registration_number}
        >
          <Input maxLength={60} {...bind('registration_number')} />
        </Field>
        <Field
          label={t('coop.fields.description')}
          optional={t('common.optional')}
          error={errors.fields.description}
        >
          <Textarea maxLength={1000} {...bind('description')} />
        </Field>
        <SubmitButton pending={apply.isPending} pendingLabel={t('common.saving')}>
          {t('coop.apply.submit')}
        </SubmitButton>
      </form>
    </div>
  )
}
