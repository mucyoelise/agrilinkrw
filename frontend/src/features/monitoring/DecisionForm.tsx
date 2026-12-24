import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Textarea } from '@/components/ui/input'
import { toFormErrors } from '@/lib/errors'

export type Decision = 'approve' | 'reject'

/** Confirms a decision, with an optional note that the person gets by email. */
export function DecisionForm({
  decision,
  confirmLabel,
  error,
  pending,
  onSubmit,
  onCancel,
}: {
  decision: Decision
  confirmLabel: string
  error: unknown
  pending: boolean
  onSubmit: (note: string) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [note, setNote] = useState('')
  const errors = toFormErrors(error, t)
  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault()
        onSubmit(note.trim())
      }}
      className="bg-muted/50 max-w-xl space-y-3 rounded-md border p-3"
    >
      {errors.form && <Alert variant="error">{errors.form}</Alert>}
      <Field
        label={t('system.reviews.note')}
        optional={t('common.optional')}
        hint={t('system.cooperatives.noteHint')}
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
          variant={decision === 'reject' ? 'destructive' : 'default'}
          disabled={pending}
        >
          {confirmLabel}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  )
}
