import { useId, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'

import { BackLink } from '@/components/ui/back-link'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field } from '@/components/ui/field'
import { Input, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { LoadingState } from '@/components/ui/loading'
import { InlineProgress } from '@/components/ui/spinner'
import { LoadError } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { isPositiveDecimal } from '@/features/crops/api'
import { useAreas } from '@/features/farms/api'
import { isValidAmount } from '@/features/finance/api'
import { serverLabel, serverName } from '@/i18n/serverNames'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'

import {
  LISTING_UNITS,
  categoriesFor,
  useDeleteListing,
  useDeletePhoto,
  useListingSources,
  useMyListing,
  useMyProfile,
  useSaveListing,
  useUploadPhoto,
  type ListingCategory,
  type ListingStatus,
  type ListingUnit,
  type MyListing,
  type MyProfile,
} from './api'
import { StockPanel } from './StockPanel'
import { PhotoBox } from './parts'

const MAX_PHOTOS = 5
const MAX_BYTES = 5 * 1024 * 1024

export function ListingFormPage() {
  const { t } = useTranslation()
  const id = Number(useParams().listingId)
  const editing = Number.isInteger(id) && id > 0
  const profile = useMyProfile()
  const listing = useMyListing(id)
  // The listing's buttons come after the stock and photos, at the end of the page.
  const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null)

  if (profile.isPending || (editing && listing.isPending))
    return <LoadingState shape="form" label={t('common.loading')} />
  if (profile.isError) {
    return isApiError(profile.error, 404) ? (
      <Alert variant="info">
        {t('market.selling.profileFirst.body')}{' '}
        <Link
          to="/market/selling"
          className="text-primary font-medium underline underline-offset-4 hover:decoration-2"
        >
          {t('market.selling.createProfile')}
        </Link>
      </Alert>
    ) : (
      <LoadError onRetry={() => void profile.refetch()} />
    )
  }
  if (editing && listing.isError) {
    return isApiError(listing.error, 404) ? (
      <Alert variant="error">{t('market.listingNotFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void listing.refetch()} />
    )
  }
  return (
    <div className="max-w-3xl space-y-6">
      <BackLink to="/market/selling">{t('market.selling.title')}</BackLink>
      <ListingForm
        // Re-initialise when the stock changes (restock, order), so the quantity field and the
        // "changed?" check below always start from the server's current value.
        key={listing.data ? `${listing.data.id}:${listing.data.quantity}` : 'new'}
        profile={profile.data}
        listing={editing ? listing.data : undefined}
        actionsSlot={actionsSlot}
      />
      {editing && listing.data && <StockPanel listing={listing.data} />}
      {editing && listing.data && <Photos listing={listing.data} />}
      <div ref={setActionsSlot} />
    </div>
  )
}

type ListingFormProps = {
  profile: MyProfile
  listing?: MyListing
  /** Where to show the buttons: outside the form, because the stock panel has its own form. */
  actionsSlot: HTMLElement | null
}

function ListingForm({ profile, listing, actionsSlot }: ListingFormProps) {
  const formId = useId()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const save = useSaveListing()
  const remove = useDeleteListing()
  const sources = useListingSources()
  const provinces = useAreas(null, 'province')
  const categories = categoriesFor(profile.seller_type)
  const [title, setTitle] = useState(listing?.title ?? '')
  const [category, setCategory] = useState<ListingCategory | ''>(listing?.category ?? '')
  const [description, setDescription] = useState(listing?.description ?? '')
  const [quantity, setQuantity] = useState(listing ? String(Number(listing.quantity)) : '')
  const [unit, setUnit] = useState<ListingUnit>(listing?.unit ?? 'kg')
  const [price, setPrice] = useState(listing ? String(Number(listing.price_rwf)) : '')
  const [province, setProvince] = useState<number | null>(
    listing?.location.province.id ?? profile.location.province.id,
  )
  const [district, setDistrict] = useState<number | null>(listing?.district ?? profile.district)
  const districts = useAreas(province)
  const [source, setSource] = useState(
    listing?.source ? `${listing.source.kind}:${listing.source.id}` : '',
  )
  const [local, setLocal] = useState<Record<string, string>>({})
  const errors = toFormErrors(save.error ?? remove.error, t)
  const err = (f: string) => local[f] ?? errors.fields[f]

  function submit(status: ListingStatus) {
    const missing: Record<string, string> = {}
    if (!title.trim()) missing.title = t('errors.required')
    if (!category) missing.category = t('errors.required')
    // An existing listing may be set to 0 (sold out); a new one needs a quantity.
    const zeroAllowed = Boolean(listing) && Number(quantity) === 0 && quantity.trim() !== ''
    if (!isPositiveDecimal(quantity) && !zeroAllowed)
      missing.quantity = t('crops.form.quantityInvalid')
    if (!isValidAmount(price)) missing.price_rwf = t('finance.form.amountInvalid')
    if (!district) missing.district = t('errors.required')
    setLocal(missing)
    if (Object.keys(missing).length > 0 || !category || !district) return
    const [kind, sourceId] = source.split(':')
    const id = Number(sourceId) || null
    save.mutate(
      {
        id: listing?.id,
        title: title.trim(),
        category,
        description: description.trim(),
        // Sent only when changed: resending an old value would undo stock that orders
        // reserved meanwhile (the server records a change as a stock adjustment).
        ...(!listing || Number(quantity) !== Number(listing.quantity)
          ? { quantity: quantity.trim() }
          : {}),
        unit,
        price_rwf: price.trim(),
        district,
        status,
        source_cycle: kind === 'planting_cycle' ? id : null,
        source_batch: kind === 'batch' ? id : null,
        source_animal: kind === 'animal' ? id : null,
      },
      {
        onSuccess: (saved) =>
          navigate(`/market/selling/listings/${saved.id}`, { replace: !listing }),
      },
    )
  }

  const status = listing?.status ?? 'draft'
  const s = sources.data
  const hasSources = s && s.planting_cycles.length + s.batches.length + s.animals.length > 0

  return (
    <>
      <form
        id={formId}
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          submit(status === 'published' ? 'published' : 'draft')
        }}
        noValidate
        className="space-y-5"
      >
        <h1 className="text-2xl font-bold">
          {listing ? t('market.form.editTitle') : t('market.selling.newListing')}
        </h1>
        {listing && (
          <Alert variant={listing.status === 'published' ? 'success' : 'info'}>
            {t(`market.form.statusNote.${listing.status}`)}
            {listing.status === 'published' && (
              <>
                {' '}
                <Link
                  to={`/market/listings/${listing.id}`}
                  className="text-primary font-medium underline underline-offset-4 hover:decoration-2"
                >
                  {t('market.form.viewPublic')}
                </Link>
              </>
            )}
          </Alert>
        )}
        {hasSources && (
          <Field
            label={t('market.form.source')}
            optional={t('common.optional')}
            hint={t('market.form.sourceHint')}
            error={err('source_cycle') ?? err('source_batch') ?? err('source_animal')}
          >
            <Select value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="">{t('market.form.noSource')}</option>
              {s.planting_cycles.length > 0 && (
                <optgroup label={t('market.form.sourceCycles')}>
                  {s.planting_cycles.map((c) => (
                    <option key={c.id} value={`planting_cycle:${c.id}`}>
                      {serverLabel(c.label)} — {c.farm}
                    </option>
                  ))}
                </optgroup>
              )}
              {s.batches.length > 0 && (
                <optgroup label={t('market.form.sourceBatches')}>
                  {s.batches.map((b) => (
                    <option key={b.id} value={`batch:${b.id}`}>
                      {b.label} — {b.farm}
                    </option>
                  ))}
                </optgroup>
              )}
              {s.animals.length > 0 && (
                <optgroup label={t('market.form.sourceAnimals')}>
                  {s.animals.map((a) => (
                    <option key={a.id} value={`animal:${a.id}`}>
                      {serverLabel(a.label)} — {a.farm}
                    </option>
                  ))}
                </optgroup>
              )}
            </Select>
          </Field>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={t('market.form.title')}
            hint={t('market.form.titleHint')}
            error={err('title')}
          >
            <Input maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label={t('market.form.category')} error={err('category')}>
            <Select
              value={category}
              onChange={(e) => setCategory(e.target.value as ListingCategory)}
            >
              <option value="">{t('common.choose')}</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {t(`listingCategories.${c}`)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field
            label={t('market.form.quantity')}
            hint={listing ? t('market.stock.quantityHint') : undefined}
            error={err('quantity')}
          >
            <Input
              inputMode="decimal"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value.replace(',', '.'))}
            />
          </Field>
          <Field label={t('market.form.unit')} error={err('unit')}>
            <Select value={unit} onChange={(e) => setUnit(e.target.value as ListingUnit)}>
              {LISTING_UNITS.map((u) => (
                <option key={u} value={u}>
                  {t(`listingUnits.${u}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={t('market.form.price', { unit: t(`listingUnits.${unit}`) })}
            error={err('price_rwf')}
          >
            <Input
              inputMode="decimal"
              autoComplete="off"
              value={price}
              onChange={(e) => setPrice(e.target.value.replace(/[\s,]/g, ''))}
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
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
          label={t('market.form.description')}
          optional={t('common.optional')}
          hint={t('market.form.descriptionHint')}
          error={err('description')}
        >
          <Textarea
            maxLength={3000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
      </form>
      {actionsSlot &&
        createPortal(
          <div className="space-y-3 border-t pt-5">
            {errors.form && <Alert variant="error">{errors.form}</Alert>}
            <div className="flex flex-wrap items-center gap-2">
              {status !== 'published' && (
                <Button
                  type="button"
                  form={formId}
                  disabled={save.isPending}
                  onClick={() => submit('published')}
                >
                  {t('market.form.publish')}
                </Button>
              )}
              <SubmitButton
                form={formId}
                variant={status === 'published' ? 'default' : 'outline'}
                pending={save.isPending}
                pendingLabel={t('common.saving')}
              >
                {status === 'published' ? t('common.saveChanges') : t('market.form.saveDraft')}
              </SubmitButton>
              {status === 'published' && (
                <Button
                  type="button"
                  form={formId}
                  variant="outline"
                  disabled={save.isPending}
                  onClick={() => submit('closed')}
                >
                  {t('market.form.close')}
                </Button>
              )}
              {listing && listing.inquiry_count === 0 && (
                <Button
                  type="button"
                  form={formId}
                  variant="ghost"
                  disabled={remove.isPending}
                  onClick={() => {
                    if (window.confirm(t('market.form.deleteConfirm', { title: listing.title }))) {
                      remove.mutate(listing.id, {
                        onSuccess: () => navigate('/market/selling', { replace: true }),
                      })
                    }
                  }}
                >
                  {t('common.delete')}
                </Button>
              )}
            </div>
            <p className="text-muted-foreground text-xs">{t('market.form.publicNote')}</p>
          </div>,
          actionsSlot,
        )}
    </>
  )
}

function Photos({ listing }: { listing: MyListing }) {
  const { t } = useTranslation()
  const upload = useUploadPhoto(listing.id)
  const remove = useDeletePhoto(listing.id)
  const input = useRef<HTMLInputElement>(null)
  const [local, setLocal] = useState('')
  const errors = toFormErrors(upload.error ?? remove.error, t)
  const full = listing.photos.length >= MAX_PHOTOS

  function onPick(file: File | undefined) {
    if (!file) return
    if (file.size > MAX_BYTES) {
      setLocal(t('market.photosCard.tooBig'))
      return
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setLocal(t('market.photosCard.wrongType'))
      return
    }
    setLocal('')
    upload.mutate(file, {
      onSettled: () => {
        if (input.current) input.current.value = ''
      },
    })
  }

  return (
    <Card aria-labelledby="photos-title">
      <CardHeader>
        <CardTitle id="photos-title">{t('market.photosCard.title')}</CardTitle>
        <CardDescription>{t('market.photosCard.hint')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {(local || errors.fields.image || errors.form) && (
          <Alert variant="error">{local || errors.fields.image || errors.form}</Alert>
        )}
        {listing.photos.length > 0 && (
          <ul className="flex flex-wrap gap-3">
            {listing.photos.map((p, i) => (
              <li key={p.id} className="space-y-1">
                <PhotoBox
                  photo={p}
                  alt={t('market.photosCard.photoN', { n: i + 1 })}
                  className="size-28"
                />
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(p.id)}
                  aria-label={t('market.photosCard.removeN', { n: i + 1 })}
                >
                  {t('market.photosCard.remove')}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <label className="block text-sm">
          <span className="font-medium">
            {full ? t('market.photosCard.full') : t('market.photosCard.add')}
          </span>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={full || upload.isPending}
            onChange={(e) => onPick(e.target.files?.[0])}
            className="file:bg-secondary file:text-secondary-foreground mt-1 block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:px-3 file:py-2"
          />
        </label>
        {upload.isPending && <InlineProgress label={t('market.photosCard.uploading')} />}
      </CardContent>
    </Card>
  )
}
