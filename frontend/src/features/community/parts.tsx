import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { SubmitButton } from '@/components/ui/submit-button'
import { useCurrentUser } from '@/features/auth/api'
import { toFormErrors } from '@/lib/errors'
import { formatKigaliDateTime } from '@/lib/format'

import { TOPICS, useReport, type Author, type ContentKind, type Language, type Topic } from './api'

const REASONS = ['spam', 'harmful', 'wrong', 'abuse', 'private', 'other'] as const

/** Shown on every community page: people's experience, not professional diagnosis. */
export function AdviceNote() {
  const { t } = useTranslation()
  return <p className="text-muted-foreground text-xs">{t('community.adviceNote')}</p>
}

export function AuthorLine({ author, date }: { author: Author; date?: string | null }) {
  const { t, i18n } = useTranslation()
  return (
    <span className="text-muted-foreground inline-flex flex-wrap items-center gap-1.5 text-xs">
      <span className="text-foreground font-medium">{author.name}</span>
      {author.expert_field && (
        <Badge variant="success" title={t('community.expertHint')}>
          {t('community.expertBadge', { field: t(`expertFields.${author.expert_field}`) })}
        </Badge>
      )}
      {date && <span>· {formatKigaliDateTime(date, i18n.language)}</span>}
    </span>
  )
}

export function TopicChips({ topics, language }: { topics: Topic[]; language?: Language }) {
  const { t } = useTranslation()
  return (
    <span className="flex flex-wrap gap-1">
      {topics.map((topic) => (
        <Badge key={topic} variant="outline">
          {t(`topics.${topic}`)}
        </Badge>
      ))}
      {language === 'rw' && <Badge variant="secondary">{t('languages.rw')}</Badge>}
    </span>
  )
}

/** Up to 3 topics as checkboxes. */
export function TopicPicker({
  value,
  onChange,
  error,
}: {
  value: Topic[]
  onChange: (topics: Topic[]) => void
  error?: string
}) {
  const { t } = useTranslation()
  return (
    <fieldset className="space-y-1">
      <legend className="text-sm font-medium">{t('community.form.topics')}</legend>
      <p className="text-muted-foreground text-xs">{t('community.form.topicsHint')}</p>
      <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
        {TOPICS.map((topic) => (
          <label key={topic} className="flex min-h-8 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={value.includes(topic)}
              disabled={!value.includes(topic) && value.length >= 3}
              onChange={(e) =>
                onChange(e.target.checked ? [...value, topic] : value.filter((v) => v !== topic))
              }
            />
            {t(`topics.${topic}`)}
          </label>
        ))}
      </div>
      {error && (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  )
}

export function LanguageSelect({
  value,
  onChange,
}: {
  value: Language
  onChange: (language: Language) => void
}) {
  const { t } = useTranslation()
  return (
    <Field label={t('community.form.language')}>
      <Select value={value} onChange={(e) => onChange(e.target.value as Language)}>
        <option value="en">{t('languages.en')}</option>
        <option value="rw">{t('languages.rw')}</option>
      </Select>
    </Field>
  )
}

/** "Report" link that opens a small form; signed-in users only, never on own posts. */
export function ReportButton({ kind, id, mine }: { kind: ContentKind; id: number; mine: boolean }) {
  const { t } = useTranslation()
  const { data: user } = useCurrentUser()
  const report = useReport()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [local, setLocal] = useState<string | undefined>()
  const errors = toFormErrors(report.error, t)
  if (!user || mine) return null
  if (report.isSuccess) {
    return <p className="text-muted-foreground text-xs">{t('community.report.thanks')}</p>
  }
  if (!open) {
    return (
      <button
        type="button"
        className="text-muted-foreground hover:text-foreground text-xs underline underline-offset-4 hover:decoration-2"
        onClick={() => setOpen(true)}
      >
        {t('community.report.open')}
      </button>
    )
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!reason) {
      setLocal(t('errors.required'))
      return
    }
    report.mutate({ kind, id, reason, note: note.trim() })
  }

  return (
    <form onSubmit={submit} noValidate className="bg-muted/40 space-y-2 rounded-md border p-3">
      {errors.form && <Alert variant="error">{errors.form}</Alert>}
      <Field label={t('community.report.reason')} error={local ?? errors.fields.reason}>
        <Select value={reason} onChange={(e) => setReason(e.target.value)}>
          <option value="">{t('common.choose')}</option>
          {REASONS.map((r) => (
            <option key={r} value={r}>
              {t(`reportReasons.${r}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('community.report.note')} optional={t('common.optional')}>
        <Textarea maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <SubmitButton size="sm" pending={report.isPending} pendingLabel={t('common.sending')}>
          {t('community.report.send')}
        </SubmitButton>
        <Button size="sm" variant="outline" onClick={() => setOpen(false)}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  )
}

/** Plain text with paragraphs; never rendered as HTML. */
export function PlainText({ text }: { text: string }) {
  return (
    <div className="space-y-3 text-sm leading-relaxed">
      {text.split(/\n{2,}/).map((para, i) => (
        <p key={i} className="break-words whitespace-pre-line">
          {para}
        </p>
      ))}
    </div>
  )
}
