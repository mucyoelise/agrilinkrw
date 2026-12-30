import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Textarea } from '@/components/ui/input'
import { LoadingState } from '@/components/ui/loading'
import { LoadError, Pager } from '@/components/ui/states'
import { serverName } from '@/i18n/serverNames'
import { toFormErrors } from '@/lib/errors'
import { formatKigaliDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

import { useDecideReview, useReviews, type ReviewItem } from './api'
import { FilterSelect, SearchForm } from './SearchForm'

const TABS = ['waiting', 'reviewed'] as const
const KINDS = ['shop', 'transport'] as const
const PUBLIC_PAGE = { shop: '/market/sellers', transport: '/transport/providers' }

/** Give or remove the "Reviewed by AgriLink" badge of shops and transport companies. */
export function ReviewsPage() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const status = TABS.find((tab) => tab === params.get('status')) ?? 'waiting'
  const kind = KINDS.find((value) => value === params.get('kind')) ?? ''
  const q = params.get('q') ?? ''
  const page = Math.max(1, Number(params.get('page')) || 1)
  const [message, setMessage] = useState('')
  const reviews = useReviews({ status, kind, q, page })

  function update(next: Record<string, string>) {
    const merged = new URLSearchParams(params)
    merged.delete('page')
    for (const [key, value] of Object.entries(next)) {
      if (value) merged.set(key, value)
      else merged.delete(key)
    }
    setParams(merged, { replace: true })
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{t('system.reviews.title')}</h1>
        <p className="text-muted-foreground mt-1 text-sm">{t('system.reviews.description')}</p>
      </div>
      <div className="bg-muted flex w-fit rounded-md p-1">
        {TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            aria-pressed={status === tab}
            className={cn(
              'min-h-9 rounded-sm px-3 text-sm font-medium',
              status === tab ? 'bg-card shadow-xs' : 'text-muted-foreground',
            )}
            onClick={() => {
              setMessage('')
              update({ status: tab === 'waiting' ? '' : tab })
            }}
          >
            {t(`system.reviews.tabs.${tab}`)}
          </button>
        ))}
      </div>
      <SearchForm
        initial={q}
        label={t('system.reviews.search')}
        onSearch={(value) => update({ q: value })}
      >
        <FilterSelect
          label={t('system.reviews.kind')}
          value={kind}
          options={KINDS.map((value) => [value, t(`system.reviews.kinds.${value}`)])}
          onChange={(value) => update({ kind: value })}
        />
      </SearchForm>
      {message && <Alert variant="success">{message}</Alert>}
      {reviews.isPending && <LoadingState label={t('common.loading')} />}
      {reviews.isError && <LoadError onRetry={() => void reviews.refetch()} />}
      {reviews.data?.count === 0 && (
        <p className="bg-card text-muted-foreground rounded-lg border border-dashed p-8 text-center text-sm">
          {t(`system.reviews.${q || kind ? 'noMatch' : `empty.${status}`}`)}
        </p>
      )}
      {reviews.data && reviews.data.count > 0 && (
        <>
          <ul className="bg-card divide-y rounded-lg border shadow-sm">
            {reviews.data.results.map((item) => (
              <ReviewRow
                key={`${item.kind}-${item.id}-${item.reviewed}`}
                item={item}
                onStart={() => setMessage('')}
                onDone={(text) => {
                  setMessage(text)
                  update({})
                }}
              />
            ))}
          </ul>
          <Pager
            page={page}
            count={reviews.data.count}
            pageSize={20}
            onPage={(next) => update({ page: String(next) })}
          />
        </>
      )}
    </div>
  )
}

function ReviewRow({
  item,
  onStart,
  onDone,
}: {
  item: ReviewItem
  onStart: () => void
  onDone: (message: string) => void
}) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const decide = useDecideReview()
  const { name, owner } = item
  const decision = item.reviewed ? 'remove' : 'approve'
  const date = (value: string) => formatKigaliDateTime(value, i18n.language)
  const errors = toFormErrors(decide.error, t)

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    decide.mutate(
      { kind: item.kind, id: item.id, decision, note: note.trim() },
      { onSuccess: () => onDone(t(`system.reviews.done.${decision}`, { name })) },
    )
  }

  return (
    <li className="space-y-3 p-4 text-sm">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1 basis-64 space-y-1">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-bold break-words">
            {name}
            <Badge variant="outline">{t(`system.reviews.kinds.${item.kind}`)}</Badge>
            {item.suspended && <Badge variant="destructive">{t('system.reviews.suspended')}</Badge>}
          </h2>
          <p>
            {item.district}, {serverName(item.province)} ·{' '}
            {item.seller_type
              ? t(`sellerTypes.${item.seller_type}`)
              : item.vehicle_types.map((type) => t(`vehicleTypes.${type}`)).join(', ')}
          </p>
          {item.description && (
            <p className="text-muted-foreground max-w-prose break-words">{item.description}</p>
          )}
          <p className="break-words">
            {t('system.reviews.owner', { name: owner.full_name || owner.email })} · {owner.email}
            {owner.phone_number && ` · ${owner.phone_number}`}{' '}
            <Badge variant={owner.email_verified ? 'success' : 'warning'}>
              {t(owner.email_verified ? 'system.people.confirmed' : 'system.people.unconfirmed')}
            </Badge>
          </p>
          <p className="text-muted-foreground text-xs">
            {t('system.reviews.created', { date: date(item.created_at) })}
          </p>
          {item.reviewed && item.reviewed_at && (
            <p>
              {t('system.reviews.reviewedBy', {
                name: item.reviewed_by ?? t('system.reviews.unknown'),
                date: date(item.reviewed_at),
              })}
            </p>
          )}
          {!item.suspended && (
            <Link
              to={`${PUBLIC_PAGE[item.kind]}/${item.id}`}
              aria-label={t('system.reviews.publicPageName', { name })}
              className="text-primary font-medium underline underline-offset-4 hover:decoration-2"
            >
              {t('system.reviews.publicPage')}
            </Link>
          )}
        </div>
        {!open && (
          <Button
            variant={item.reviewed ? 'outline' : 'default'}
            aria-label={t(`system.reviews.${decision}Name`, { name })}
            onClick={() => {
              onStart()
              setOpen(true)
            }}
          >
            {t(`system.reviews.${decision}`)}
          </Button>
        )}
      </div>

      {open && (
        <form onSubmit={onSubmit} className="bg-muted/50 max-w-xl space-y-3 rounded-md border p-3">
          {errors.form && <Alert variant="error">{errors.form}</Alert>}
          <Field
            label={t('system.reviews.note')}
            optional={t('common.optional')}
            hint={t('system.reviews.noteHint')}
            error={errors.fields.note}
          >
            <Textarea
              autoFocus
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              variant={item.reviewed ? 'destructive' : 'default'}
              disabled={decide.isPending}
            >
              {t(`system.reviews.confirm.${decision}`)}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              {t('common.cancel')}
            </Button>
          </div>
        </form>
      )}

      {item.history.length > 0 && (
        <details>
          <summary className="text-primary w-fit cursor-pointer font-medium">
            {t('system.reviews.history', { count: item.history.length })}
          </summary>
          <ul className="mt-2 space-y-2 border-l-2 pl-3">
            {item.history.map((entry) => (
              <li key={`${entry.decided_at}-${entry.approved}`}>
                {t(`system.reviews.entry.${entry.approved ? 'approve' : 'remove'}`, {
                  name: entry.decided_by ?? t('system.reviews.unknown'),
                  date: date(entry.decided_at),
                })}
                {entry.note && (
                  <span className="text-muted-foreground block break-words whitespace-pre-line">
                    {entry.note}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  )
}
