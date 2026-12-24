import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input, Textarea } from '@/components/ui/input'
import { LoadingState } from '@/components/ui/loading'
import { EmptyState, LoadError, Pager } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { DistrictSelect } from '@/features/transport/parts'
import { toFormErrors } from '@/lib/errors'
import { formatKigaliDateTime } from '@/lib/format'

import {
  useAnnouncements,
  useCentres,
  useDeleteAnnouncement,
  useDeleteCentre,
  useSaveAnnouncement,
  useSaveCentre,
  type Announcement,
  type Centre,
} from './api'
import { useCoopId } from './coopContext'

type ListQuery<T> = {
  data?: { count: number; results: T[] }
  isPending: boolean
  isError: boolean
  refetch: () => unknown
}

/** A list with one form at a time: a new record, or the one being changed. */
function RecordList<T extends { id: number }>({
  section,
  query,
  page,
  onPage,
  nameOf,
  renderItem,
  renderForm,
  onDelete,
  deleteError,
}: {
  section: 'centres' | 'announcements'
  query: ListQuery<T>
  page: number
  onPage: (page: number) => void
  nameOf: (item: T) => string
  renderItem: (item: T) => ReactNode
  renderForm: (item: T | null, close: () => void) => ReactNode
  onDelete: (id: number) => void
  deleteError: unknown
}) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState<number | 'new' | null>(null)
  const close = () => setEditing(null)
  return (
    <div className="max-w-4xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t(`coop.${section}.title`)}</h1>
          <p className="text-muted-foreground mt-1 text-sm">{t(`coop.${section}.description`)}</p>
        </div>
        {editing !== 'new' && (
          <Button onClick={() => setEditing('new')}>{t(`coop.${section}.add`)}</Button>
        )}
      </div>
      {editing === 'new' && (
        <div className="bg-card rounded-lg border p-4 shadow-sm">{renderForm(null, close)}</div>
      )}
      {Boolean(deleteError) && <Alert variant="error">{toFormErrors(deleteError, t).form}</Alert>}
      {query.isPending && <LoadingState label={t('common.loading')} />}
      {query.isError && <LoadError onRetry={() => void query.refetch()} />}
      {query.data?.count === 0 && editing !== 'new' && (
        <EmptyState title={t(`coop.${section}.empty`)} />
      )}
      {query.data && query.data.count > 0 && (
        <>
          <ul className="bg-card divide-y rounded-lg border shadow-sm">
            {query.data.results.map((item) => (
              <li key={item.id} className="p-4 text-sm">
                {editing === item.id ? (
                  renderForm(item, close)
                ) : (
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="min-w-0 flex-1 basis-56 space-y-1">{renderItem(item)}</div>
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={t('coop.editName', { name: nameOf(item) })}
                      onClick={() => setEditing(item.id)}
                    >
                      {t('coop.edit')}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={t('coop.deleteName', { name: nameOf(item) })}
                      onClick={() => {
                        if (window.confirm(t('coop.confirmDelete', { name: nameOf(item) }))) {
                          onDelete(item.id)
                        }
                      }}
                    >
                      {t('coop.delete')}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <Pager page={page} count={query.data.count} pageSize={20} onPage={onPage} />
        </>
      )}
    </div>
  )
}

function FormButtons({ pending, onCancel }: { pending: boolean; onCancel: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap gap-2">
      <SubmitButton pending={pending} pendingLabel={t('common.saving')}>
        {t('coop.save')}
      </SubmitButton>
      <Button type="button" variant="ghost" onClick={onCancel}>
        {t('common.cancel')}
      </Button>
    </div>
  )
}

export function CoopCentresPage() {
  const id = useCoopId()
  const [page, setPage] = useState(1)
  const remove = useDeleteCentre(id)
  return (
    <RecordList<Centre>
      section="centres"
      query={useCentres(id, page)}
      page={page}
      onPage={setPage}
      nameOf={(centre) => centre.name}
      renderItem={(centre) => (
        <>
          <h2 className="text-base font-bold break-words">{centre.name}</h2>
          <p className="break-words">
            {centre.address}, {centre.district_detail.name}
          </p>
        </>
      )}
      renderForm={(centre, close) => <CentreForm coop={id} centre={centre} onClose={close} />}
      onDelete={(row) => {
        setPage(1)
        remove.mutate(row)
      }}
      deleteError={remove.error}
    />
  )
}

function CentreForm({
  coop,
  centre,
  onClose,
}: {
  coop: number
  centre: Centre | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const save = useSaveCentre(coop)
  const [name, setName] = useState(centre?.name ?? '')
  const [address, setAddress] = useState(centre?.address ?? '')
  const [district, setDistrict] = useState<number | null>(centre?.district ?? null)
  const [tried, setTried] = useState(false)
  const errors = toFormErrors(save.error, t)
  const required = (filled: unknown) => (tried && !filled ? t('errors.required') : undefined)

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    setTried(true)
    if (!name.trim() || !address.trim() || !district) return
    save.mutate({ id: centre?.id, name, address, district }, { onSuccess: onClose })
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {errors.form && <Alert variant="error">{errors.form}</Alert>}
      <Field label={t('coop.centres.name')} error={required(name.trim()) ?? errors.fields.name}>
        <Input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <DistrictSelect
        label={t('coop.fields.location')}
        value={district}
        onChange={setDistrict}
        initialProvince={centre?.district_detail.province_id}
        error={required(district) ?? errors.fields.district}
      />
      <Field
        label={t('coop.fields.address')}
        error={required(address.trim()) ?? errors.fields.address}
      >
        <Input
          required
          maxLength={255}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
        />
      </Field>
      <FormButtons pending={save.isPending} onCancel={onClose} />
    </form>
  )
}

export function CoopAnnouncementsPage() {
  const { i18n } = useTranslation()
  const id = useCoopId()
  const [page, setPage] = useState(1)
  const remove = useDeleteAnnouncement(id)
  return (
    <RecordList<Announcement>
      section="announcements"
      query={useAnnouncements(id, page)}
      page={page}
      onPage={setPage}
      nameOf={(item) => item.title}
      renderItem={(item) => (
        <>
          <h2 className="text-base font-bold break-words">{item.title}</h2>
          <p className="text-muted-foreground text-xs">
            {formatKigaliDateTime(item.created_at, i18n.language)}
          </p>
          <p className="max-w-prose break-words whitespace-pre-line">{item.body}</p>
        </>
      )}
      renderForm={(item, close) => <AnnouncementForm coop={id} item={item} onClose={close} />}
      onDelete={(row) => {
        setPage(1)
        remove.mutate(row)
      }}
      deleteError={remove.error}
    />
  )
}

function AnnouncementForm({
  coop,
  item,
  onClose,
}: {
  coop: number
  item: Announcement | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const save = useSaveAnnouncement(coop)
  const [title, setTitle] = useState(item?.title ?? '')
  const [body, setBody] = useState(item?.body ?? '')
  const [tried, setTried] = useState(false)
  const errors = toFormErrors(save.error, t)
  const required = (filled: string) => (tried && !filled ? t('errors.required') : undefined)

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    setTried(true)
    if (!title.trim() || !body.trim()) return
    save.mutate({ id: item?.id, title, body }, { onSuccess: onClose })
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {errors.form && <Alert variant="error">{errors.form}</Alert>}
      <Field
        label={t('coop.announcements.heading')}
        error={required(title.trim()) ?? errors.fields.title}
      >
        <Input required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field
        label={t('coop.announcements.body')}
        error={required(body.trim()) ?? errors.fields.body}
      >
        <Textarea
          required
          maxLength={3000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </Field>
      <FormButtons pending={save.isPending} onCancel={onClose} />
    </form>
  )
}
