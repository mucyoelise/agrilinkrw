import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { BackLink } from '@/components/ui/back-link'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button-variants'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field } from '@/components/ui/field'
import { Input, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { LoadingState } from '@/components/ui/loading'
import { EmptyState, LoadError } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { useCurrentUser } from '@/features/auth/api'
import { RoleNeeded } from '@/features/auth/RoleNeeded'
import { useAreas } from '@/features/farms/api'
import { serverName } from '@/i18n/serverNames'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'

import {
  SELLER_TYPES,
  useMyListings,
  useMyProfile,
  useSaveProfile,
  type MyProfile,
  type SellerType,
} from './api'
import { PhotoBox, Price } from './parts'

const STATUS_VARIANT = { draft: 'outline', published: 'success', closed: 'secondary' } as const

/** Seller home: shop profile and own listings. */
export function SellingPage() {
  const { t } = useTranslation()
  const { data: user } = useCurrentUser()
  const profile = useMyProfile()

  if (user && !user.email_verified) {
    return <Alert variant="info">{t('market.selling.confirmEmail')}</Alert>
  }
  if (profile.isPending) return <LoadingState shape="form" label={t('common.loading')} />
  if (profile.isError && !isApiError(profile.error, 404)) {
    return <LoadError onRetry={() => void profile.refetch()} />
  }
  const existing = profile.data
  const maySell = user?.roles.some((role) => role === 'farmer' || role === 'supplier')

  return (
    <div className="space-y-6">
      <div>
        <BackLink to="/market">{t('market.title')}</BackLink>
        <h1 className="mt-3 text-2xl font-bold">{t('market.selling.title')}</h1>
      </div>
      {existing?.suspended && <Alert variant="error">{t('market.selling.suspended')}</Alert>}
      {!existing && !maySell ? (
        <RoleNeeded to="shop" />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_1.4fr]">
          <ProfileCard profile={existing} />
          {existing ? (
            <MyListings />
          ) : (
            <EmptyState
              title={t('market.selling.profileFirst.title')}
              body={t('market.selling.profileFirst.body')}
            />
          )}
        </div>
      )}
    </div>
  )
}

function ProfileCard({ profile }: { profile?: MyProfile }) {
  const { t } = useTranslation()
  const save = useSaveProfile(Boolean(profile))
  const provinces = useAreas(null, 'province')
  const [shopName, setShopName] = useState(profile?.shop_name ?? '')
  const [type, setType] = useState<SellerType>(profile?.seller_type ?? 'producer')
  const [description, setDescription] = useState(profile?.description ?? '')
  const [province, setProvince] = useState<number | null>(profile?.location.province.id ?? null)
  const [district, setDistrict] = useState<number | null>(profile?.district ?? null)
  const districts = useAreas(province)
  const [local, setLocal] = useState<Record<string, string>>({})
  const errors = toFormErrors(save.error, t)
  const err = (f: string) => local[f] ?? errors.fields[f]

  function submit(event: FormEvent) {
    event.preventDefault()
    const missing: Record<string, string> = {}
    if (!shopName.trim()) missing.shop_name = t('errors.required')
    if (!district) missing.district = t('errors.required')
    setLocal(missing)
    if (Object.keys(missing).length > 0 || !district) return
    save.mutate({
      shop_name: shopName.trim(),
      seller_type: type,
      description: description.trim(),
      district,
    })
  }

  return (
    <Card aria-labelledby="shop-profile">
      <CardHeader>
        <CardTitle id="shop-profile" className="flex flex-wrap items-center gap-2">
          {profile ? t('market.selling.profile') : t('market.selling.createProfile')}
          {profile?.review_status === 'reviewed' && (
            <Badge variant="success">{t('market.reviewed')}</Badge>
          )}
        </CardTitle>
        <CardDescription>{t('market.selling.profileHint')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} noValidate className="space-y-4">
          {errors.form && <Alert variant="error">{errors.form}</Alert>}
          {save.isSuccess && profile && (
            <Alert variant="success">{t('market.selling.saved')}</Alert>
          )}
          <Field label={t('market.selling.shopName')} error={err('shop_name')}>
            <Input maxLength={80} value={shopName} onChange={(e) => setShopName(e.target.value)} />
          </Field>
          <Field label={t('market.selling.sellerType')} error={err('seller_type')}>
            <Select value={type} onChange={(e) => setType(e.target.value as SellerType)}>
              {SELLER_TYPES.map((v) => (
                <option key={v} value={v}>
                  {t(`sellerTypes.${v}`)}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('location.province')}>
              <Select
                value={province ?? ''}
                onChange={(e) => {
                  setProvince(Number(e.target.value) || null)
                  setDistrict(null)
                }}
              >
                <option value="">{t('common.choose')}</option>
                {(provinces.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {serverName(p.name)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('location.district')} error={err('district')}>
              <Select
                value={district ?? ''}
                disabled={!province}
                onChange={(e) => setDistrict(Number(e.target.value) || null)}
              >
                <option value="">{t('common.choose')}</option>
                {(districts.data ?? []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field
            label={t('market.selling.about')}
            optional={t('common.optional')}
            error={err('description')}
          >
            <Textarea
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <p className="text-muted-foreground text-xs">{t('market.selling.publicNote')}</p>
          <SubmitButton pending={save.isPending} pendingLabel={t('common.saving')}>
            {profile ? t('common.saveChanges') : t('market.selling.createProfile')}
          </SubmitButton>
          {profile && (
            <Link
              to={`/market/sellers/${profile.id}`}
              className="text-primary ml-3 text-sm underline underline-offset-4 hover:decoration-2"
            >
              {t('market.selling.viewPublic')}
            </Link>
          )}
        </form>
      </CardContent>
    </Card>
  )
}

function MyListings() {
  const { t } = useTranslation()
  const listings = useMyListings()
  return (
    <section aria-labelledby="my-listings" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="my-listings" className="text-lg font-bold">
          {t('market.selling.listings')}
        </h2>
        <Link to="/market/selling/listings/new" className={buttonVariants()}>
          {t('market.selling.newListing')}
        </Link>
      </div>
      {listings.isPending && <LoadingState label={t('common.loading')} />}
      {listings.isError && <LoadError onRetry={() => void listings.refetch()} />}
      {listings.data?.count === 0 && <EmptyState title={t('market.selling.noListings')} />}
      {listings.data && listings.data.count > 0 && (
        <ul className="bg-card divide-y rounded-lg border shadow-sm">
          {listings.data.results.map((l) => (
            <li key={l.id}>
              <Link
                to={`/market/selling/listings/${l.id}`}
                className="hover:bg-accent/40 flex items-center gap-3 p-3"
              >
                <PhotoBox photo={l.photos[0]} alt="" className="size-14 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium break-words">{l.title}</p>
                  <p className="text-sm">
                    <Price price={l.price_rwf} unit={l.unit} />
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {t('market.selling.inquiryCount', { count: l.inquiry_count })}
                  </p>
                </div>
                <Badge variant={STATUS_VARIANT[l.status]}>{t(`listingStatuses.${l.status}`)}</Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
