import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { Field } from '@/components/ui/field'
import { Input, Textarea } from '@/components/ui/input'
import { SubmitButton } from '@/components/ui/submit-button'
import { isValidAmount } from '@/features/finance/api'
import { toFormErrors } from '@/lib/errors'
import { formatRWF } from '@/lib/format'

import { useRequestChange, type RequestAction, type TransportRequestDetail } from './api'

type RequestActionsProps = {
  request: TransportRequestDetail
  /** Outside the chat: companies go there to negotiate, and send their quote there (DEC-70). */
  negotiateIn?: string
}

/** What the viewer can do next with a request: on its page and inside the chat. */
export function RequestActions({ request, negotiateIn }: RequestActionsProps) {
  const { t, i18n } = useTranslation()
  const change = useRequestChange(request.id)
  const [form, setForm] = useState<'quote' | 'decline' | 'cancel' | null>(null)
  const errors = toFormErrors(change.error, t)
  const can = (action: RequestAction) => request.actions.includes(action)

  function confirmThen(message: string, run: () => void) {
    if (window.confirm(message)) run()
  }

  return (
    <>
      {errors.form && <Alert variant="error">{errors.form}</Alert>}

      {!form && (
        <div className="flex flex-wrap gap-2">
          {can('quote') && negotiateIn && (
            <Link to={negotiateIn} className={buttonVariants()}>
              {t('transport.actions.negotiate')}
            </Link>
          )}
          {can('quote') && !negotiateIn && (
            <Button onClick={() => setForm('quote')}>
              {t(request.quote_rwf ? 'transport.actions.requote' : 'transport.actions.quote')}
            </Button>
          )}
          {can('accept') && (
            <Button
              disabled={change.isPending}
              onClick={() =>
                confirmThen(
                  t('transport.actions.acceptConfirm', {
                    price: formatRWF(request.quote_rwf ?? '0', i18n.language),
                  }),
                  () => change.mutate({ action: 'accept' }),
                )
              }
            >
              {t('transport.actions.accept')}
            </Button>
          )}
          {can('pickup') && (
            <Button
              disabled={change.isPending}
              onClick={() =>
                confirmThen(t('transport.actions.pickupConfirm'), () =>
                  change.mutate({ action: 'pickup' }),
                )
              }
            >
              {t('transport.actions.pickup')}
            </Button>
          )}
          {can('deliver') && (
            <Button
              disabled={change.isPending}
              onClick={() =>
                confirmThen(t('transport.actions.deliverConfirm'), () =>
                  change.mutate({ action: 'deliver' }),
                )
              }
            >
              {t('transport.actions.deliver')}
            </Button>
          )}
          {can('decline') && (
            <Button variant="outline" onClick={() => setForm('decline')}>
              {t('transport.actions.decline')}
            </Button>
          )}
          {can('cancel') && (
            <Button variant="outline" onClick={() => setForm('cancel')}>
              {t('transport.actions.cancel')}
            </Button>
          )}
        </div>
      )}
      {form === 'quote' && <QuoteForm request={request} onDone={() => setForm(null)} />}
      {(form === 'decline' || form === 'cancel') && (
        <ReasonForm requestId={request.id} action={form} onDone={() => setForm(null)} />
      )}
    </>
  )
}

function QuoteForm({ request, onDone }: { request: TransportRequestDetail; onDone: () => void }) {
  const { t } = useTranslation()
  const change = useRequestChange(request.id)
  const [price, setPrice] = useState(request.quote_rwf ? String(Number(request.quote_rwf)) : '')
  const [note, setNote] = useState(request.quote_note)
  const [local, setLocal] = useState<string | undefined>()
  const errors = toFormErrors(change.error, t)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!isValidAmount(price)) {
      setLocal(t('finance.form.amountInvalid'))
      return
    }
    change.mutate(
      { action: 'quote', price_rwf: price.trim(), note: note.trim() },
      { onSuccess: onDone },
    )
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="bg-card space-y-3 rounded-lg border p-4 shadow-sm"
    >
      {errors.form && <Alert variant="error">{errors.form}</Alert>}
      <Field label={t('transport.actions.price')} error={local ?? errors.fields.price_rwf}>
        <Input
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value.replace(',', '.'))}
        />
      </Field>
      <Field
        label={t('transport.actions.quoteNote')}
        hint={t('transport.actions.quoteNoteHint')}
        optional={t('common.optional')}
      >
        <Textarea maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <SubmitButton pending={change.isPending} pendingLabel={t('common.sending')}>
          {t('transport.actions.sendQuote')}
        </SubmitButton>
        <Button variant="outline" onClick={onDone}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  )
}

function ReasonForm({
  requestId,
  action,
  onDone,
}: {
  requestId: number
  action: 'decline' | 'cancel'
  onDone: () => void
}) {
  const { t } = useTranslation()
  const change = useRequestChange(requestId)
  const [reason, setReason] = useState('')
  const [local, setLocal] = useState<string | undefined>()
  const errors = toFormErrors(change.error, t)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (reason.trim().length < 3) {
      setLocal(t('errors.required'))
      return
    }
    change.mutate({ action, reason: reason.trim() }, { onSuccess: onDone })
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="bg-card space-y-3 rounded-lg border p-4 shadow-sm"
    >
      {errors.form && <Alert variant="error">{errors.form}</Alert>}
      <Field
        label={t('transport.actions.reason')}
        hint={t('transport.actions.reasonHint')}
        error={local ?? errors.fields.reason}
      >
        <Textarea maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <SubmitButton pending={change.isPending} pendingLabel={t('common.saving')}>
          {t(action === 'decline' ? 'transport.actions.decline' : 'transport.actions.cancelSubmit')}
        </SubmitButton>
        <Button variant="outline" onClick={onDone}>
          {t('transport.actions.keep')}
        </Button>
      </div>
    </form>
  )
}
