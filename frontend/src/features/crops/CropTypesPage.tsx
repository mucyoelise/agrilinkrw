import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { BackLink } from '@/components/ui/back-link'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { LoadingState } from '@/components/ui/loading'
import { LoadError, SectionHeader } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { useFarmContext } from '@/features/farms/farmContext'
import { serverName } from '@/i18n/serverNames'
import { toFormErrors } from '@/lib/errors'

import {
  CROP_CATEGORIES,
  useCreateCropType,
  useCropTypes,
  useDeleteCropType,
  type CropCategory,
} from './api'

/** The shared crop catalog plus this farm's own crops (owners/managers add and remove them). */
export function CropTypesPage() {
  const { t } = useTranslation()
  const { farm, canEdit } = useFarmContext()
  const types = useCropTypes(farm.id)
  const create = useCreateCropType(farm.id)
  const remove = useDeleteCropType(farm.id)
  const [name, setName] = useState('')
  const [category, setCategory] = useState<CropCategory>('other')
  const [local, setLocal] = useState('')
  const errors = toFormErrors(create.error, t)

  if (!canEdit) return <Alert variant="error">{t('crops.forbidden')}</Alert>

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      setLocal(t('errors.required'))
      return
    }
    setLocal('')
    create.mutate({ name: name.trim(), category }, { onSuccess: () => setName('') })
  }

  const own = (types.data ?? []).filter((c) => c.custom)
  const catalog = (types.data ?? []).filter((c) => !c.custom)

  return (
    <div className="max-w-3xl space-y-5">
      <BackLink to={`/farms/${farm.id}/crops`}>{t('crops.title')}</BackLink>
      <SectionHeader title={t('crops.types.title')} description={t('crops.types.description')} />
      {types.isPending && <LoadingState label={t('common.loading')} />}
      {types.isError && <LoadError onRetry={() => void types.refetch()} />}
      {remove.isError && <Alert variant="error">{toFormErrors(remove.error, t).form}</Alert>}

      <section aria-labelledby="own-crops" className="space-y-3">
        <h3 id="own-crops" className="font-bold">
          {t('crops.types.own')}
        </h3>
        {own.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t('crops.types.noneOwn')}</p>
        ) : (
          <ul className="bg-card divide-y rounded-lg border shadow-sm">
            {own.map((c) => (
              <li key={c.id} className="flex items-center gap-3 p-3 text-sm">
                <span className="flex-1 font-medium">{c.name}</span>
                <span className="text-muted-foreground">{t(`cropCategories.${c.category}`)}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={remove.isPending}
                  aria-label={t('crops.types.deleteNamed', { name: c.name })}
                  onClick={() => remove.mutate(c.id)}
                >
                  {t('common.delete')}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form
          onSubmit={submit}
          noValidate
          className="grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end"
        >
          <Field label={t('crops.types.name')} error={local || errors.fields.name || errors.form}>
            <Input maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label={t('crops.types.category')} error={errors.fields.category}>
            <Select value={category} onChange={(e) => setCategory(e.target.value as CropCategory)}>
              {CROP_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`cropCategories.${c}`)}
                </option>
              ))}
            </Select>
          </Field>
          <SubmitButton pending={create.isPending} pendingLabel={t('common.saving')}>
            {t('crops.types.add')}
          </SubmitButton>
        </form>
      </section>

      <section aria-labelledby="catalog-crops" className="space-y-2">
        <h3 id="catalog-crops" className="font-bold">
          {t('crops.types.catalog', { count: catalog.length })}
        </h3>
        <p className="text-muted-foreground text-sm">
          {catalog.map((c) => serverName(c.name)).join(', ')}
        </p>
      </section>
    </div>
  )
}
