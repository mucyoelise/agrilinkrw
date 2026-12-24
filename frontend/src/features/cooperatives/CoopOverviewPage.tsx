import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { buttonVariants } from '@/components/ui/button-variants'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field } from '@/components/ui/field'
import { CheckIcon, CommunityIcon, InquiryIcon, PlotIcon } from '@/components/ui/icons'
import { Input, Textarea } from '@/components/ui/input'
import { LoadingState } from '@/components/ui/loading'
import { LoadError } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { StatCard } from '@/features/dashboard/StatCard'
import { DistrictSelect } from '@/features/transport/parts'
import { toFormErrors } from '@/lib/errors'

import { useCoopOverview, useSaveProfile, type CoopProfile } from './api'
import { useCoopId } from './coopContext'

export function CoopOverviewPage() {
  const { t } = useTranslation()
  const id = useCoopId()
  const overview = useCoopOverview(id)
  const { data } = overview
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{t('coop.portal.overview')}</h1>
        <p className="text-muted-foreground mt-1 text-sm">{t('coop.portal.privacy')}</p>
      </div>
      {overview.isPending && <LoadingState shape="stats" label={t('common.loading')} />}
      {overview.isError && <LoadError onRetry={() => void overview.refetch()} />}
      {data && (
        <>
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-4">
            <StatCard
              label={t('coop.members.title')}
              icon={CommunityIcon}
              value={String(data.members)}
              detail={t('coop.portal.managers', { count: data.managers })}
            />
            <StatCard
              label={t('coop.members.requests')}
              icon={CheckIcon}
              value={String(data.pending_requests)}
              detail={t('coop.portal.requestsHint')}
              tone={data.pending_requests > 0 ? 'warning' : undefined}
            />
            <StatCard
              label={t('coop.centres.title')}
              icon={PlotIcon}
              value={String(data.centres)}
              detail={t('coop.portal.centresHint')}
            />
            <StatCard
              label={t('coop.announcements.title')}
              icon={InquiryIcon}
              value={String(data.announcements)}
              detail={t('coop.portal.announcementsHint')}
            />
          </dl>
          {data.pending_requests > 0 && (
            <Link
              to={`/coop/members?coop=${id}&status=pending`}
              className={buttonVariants({ className: 'w-fit' })}
            >
              {t('coop.portal.reviewRequests')}
            </Link>
          )}
          <ProfileForm profile={data.cooperative} />
        </>
      )}
    </div>
  )
}

function ProfileForm({ profile }: { profile: CoopProfile }) {
  const { t } = useTranslation()
  const save = useSaveProfile(profile.id)
  const [description, setDescription] = useState(profile.description)
  const [address, setAddress] = useState(profile.address)
  const [district, setDistrict] = useState<number | null>(profile.district)
  const errors = toFormErrors(save.error, t)

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (district) save.mutate({ description, address, district })
  }

  return (
    <Card aria-labelledby="profile-title" className="max-w-2xl">
      <CardHeader>
        <CardTitle id="profile-title">{t('coop.portal.profile')}</CardTitle>
        <CardDescription>{t('coop.portal.profileHint', { name: profile.name })}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {errors.form && <Alert variant="error">{errors.form}</Alert>}
          {save.isSuccess && <Alert variant="success">{t('coop.saved')}</Alert>}
          <Field label={t('coop.fields.description')} error={errors.fields.description}>
            <Textarea
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <DistrictSelect
            label={t('coop.fields.location')}
            value={district}
            onChange={setDistrict}
            initialProvince={profile.district_detail.province_id}
            error={district ? errors.fields.district : t('errors.required')}
          />
          <Field label={t('coop.fields.address')} error={errors.fields.address}>
            <Input maxLength={255} value={address} onChange={(e) => setAddress(e.target.value)} />
          </Field>
          <SubmitButton pending={save.isPending} pendingLabel={t('common.saving')}>
            {t('coop.save')}
          </SubmitButton>
        </form>
      </CardContent>
    </Card>
  )
}
